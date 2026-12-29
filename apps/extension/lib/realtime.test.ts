import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import type { DrawOp } from '@marklayer/types/ops';
import { ROOM_EXPIRED_CLOSE_CODE } from '@marklayer/types/wire';
import type { ConnectRoomHooks } from './realtime';

// No IndexedDB in the test DOM, and every write to `operations` schedules a draft save.
mock.module('idb-keyval', () => ({
  createStore: () => ({}),
  get: async () => undefined,
  set: async () => {},
  del: async () => {},
}));

const { onChange, operations } = await import('./ops');
const { connectionStatus } = await import('./presence');
const { connectRoom, connected, retryConnection } = await import('./realtime');
const { canEditFromRoom, forcedReadonly } = await import('./session-rights');
const { resetRoomIdentity, setAnnotationId } = await import('./room-id');
const { toasts } = await import('./toasts');

const op = (id: string): DrawOp => ({
  id,
  color: '#000',
  lineWidth: 2,
  tool: 'text',
  text: id,
  x: 0,
  y: 0,
  fontSize: 14,
});

/** Stands in for the browser socket: records what is sent, and the test plays the server. */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  // A browser fires `close` on a later task, to whichever handler is set by then.
  close() {
    this.readyState = FakeSocket.CLOSED;
    queueMicrotask(() => this.onclose?.());
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

function sentOpIds(socket: FakeSocket): string[] {
  return socket.sent.flatMap((frame) => {
    const msg: unknown = JSON.parse(frame);
    if (typeof msg !== 'object' || msg === null || !('type' in msg) || msg.type !== 'op' || !('op' in msg)) return [];
    const { op } = msg;
    return typeof op === 'object' && op !== null && 'id' in op && typeof op.id === 'string' ? [op.id] : [];
  });
}

function postedIds(body: string | undefined): string[] {
  const sent: unknown = JSON.parse(body ?? '[]');
  if (!Array.isArray(sent)) return [];
  return sent.flatMap((o: unknown) =>
    typeof o === 'object' && o !== null && 'id' in o && typeof o.id === 'string' ? [o.id] : [],
  );
}

const originals = { WebSocket: globalThis.WebSocket, fetch: globalThis.fetch };
const setGlobal = (key: 'WebSocket' | 'fetch', value: unknown) =>
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });

let teardown: (() => void) | null = null;
const connect = (hooks?: ConnectRoomHooks) => {
  teardown = connectRoom({ roomId: 'room-1', origin: 'https://marklayer.app', hooks });
  const socket = FakeSocket.instances.at(-1);
  if (!socket) throw new Error('connectRoom opened no socket');
  return socket;
};

describe('connectRoom', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    setGlobal('WebSocket', FakeSocket);
    // The offline REST fallback must never reach the network from a test.
    setGlobal('fetch', async () => new Response('{}'));
    operations.value = [];
  });

  afterEach(() => {
    teardown?.();
    teardown = null;
    operations.value = [];
  });

  afterAll(() => {
    setGlobal('WebSocket', originals.WebSocket);
    setGlobal('fetch', originals.fetch);
  });

  test('a presenter says nothing on a host with no follow to explain', () => {
    const socket = connect();
    socket.open();
    socket.receive({ type: 'flock', peerId: 'p1', name: 'Ana', on: true });
    expect(toasts.value.filter((t) => t.message.includes('presenting'))).toEqual([]);
  });

  test('a host-forced read-only session hears nothing of an access flip', () => {
    const accessToasts = () => toasts.value.filter((t) => t.message.includes('edit this link'));
    canEditFromRoom.value = false;
    forcedReadonly.value = true;
    connect().receive({ type: 'access', canEdit: true });
    expect(accessToasts()).toEqual([]);
    teardown?.();
    forcedReadonly.value = false;

    canEditFromRoom.value = false;
    connect().receive({ type: 'access', canEdit: true });
    expect(accessToasts()).toHaveLength(1);
    canEditFromRoom.value = undefined;
  });

  // Access belongs to the room: carried past it, it would hold the extension's own page read-only.
  test('leaving a view-only room gives write access back', () => {
    connect().receive({ type: 'access', canEdit: false });
    expect(canEditFromRoom.value).toBe(false);
    teardown?.();
    teardown = null;
    expect(canEditFromRoom.value).toBeUndefined();
  });

  test('arrival keeps local work and flushes the offline queue in order', () => {
    operations.value = [op('L')];
    const socket = connect();
    onChange.value?.({ type: 'op', op: op('A') });
    onChange.value?.({ type: 'op', op: op('B') });
    expect(socket.sent).toEqual([]);

    socket.open();
    socket.receive({ type: 'init', ops: [op('R')], peers: [] });

    expect(sentOpIds(socket)).toEqual(['A', 'B']);
    expect(operations.value.map((o) => o.id)).toEqual(['R', 'L']);
  });

  test('a long offline queue drains in slices, in order, without dropping the tail', async () => {
    const socket = connect();
    for (let i = 0; i < 1000; i++) onChange.value?.({ type: 'op', op: op(`q${i}`) });
    socket.open();
    // Past the first burst the rest waits, and a live op queues behind it rather than overtaking.
    expect(sentOpIds(socket)).toHaveLength(800);
    onChange.value?.({ type: 'op', op: op('live') });
    expect(sentOpIds(socket)).toHaveLength(800);

    await Bun.sleep(2100);
    const ids = sentOpIds(socket);
    expect(ids).toHaveLength(1001);
    expect(ids.at(-2)).toBe('q999');
    expect(ids.at(-1)).toBe('live');
  });

  test('a torn-down room cannot write ops', async () => {
    const socket = connect();
    socket.open();
    socket.receive({ type: 'init', ops: [op('R')], peers: [] });
    const before = operations.value;

    teardown?.();
    teardown = null;
    // Frames still in flight from the old room, delivered the way the browser would.
    socket.receive({ type: 'op', op: op('X') });
    socket.receive({ type: 'clear' });
    expect(operations.value).toBe(before);

    // The first reconnect backs off 1s; give it the chance to fire.
    await Bun.sleep(1100);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  test('X38 teardown leaves no interval running', () => {
    const isTimer = (handle: unknown): handle is ReturnType<typeof setInterval> => typeof handle === 'object';
    const started = spyOn(globalThis, 'setInterval');
    const cleared = spyOn(globalThis, 'clearInterval');
    const handles = () => started.mock.results.map((result) => result.value);
    try {
      connect().open();
      teardown?.();
      teardown = null;
      const stopped: unknown[] = cleared.mock.calls.map(([handle]) => handle);
      expect(handles().filter((handle) => !stopped.includes(handle))).toEqual([]);
    } finally {
      started.mockRestore();
      cleared.mockRestore();
      for (const handle of handles().filter(isTimer)) clearInterval(handle);
    }
  });

  test('a malformed iceServers in init costs the relay, not the room', () => {
    const socket = connect();
    socket.open();
    socket.receive({ type: 'init', ops: [op('R')], peers: [], iceServers: 'not-a-list' });
    expect(operations.value.map((o) => o.id)).toEqual(['R']);
  });

  test('a frame the wire schema refuses changes nothing', () => {
    const socket = connect();
    socket.open();
    socket.receive({ type: 'init', ops: [op('R')], peers: [] });
    socket.receive({ type: 'op', op: { id: 'no-tool' } });
    expect(operations.value.map((o) => o.id)).toEqual(['R']);
  });

  test('an outage is called disconnected and said once, and retry now forces the next attempt', async () => {
    const outageToasts = () => toasts.value.filter((t) => t.message.startsWith('Unable to connect to the room'));
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const before = outageToasts().length;

    let socket = connect();
    expect(retryConnection.value).not.toBeNull();
    // Three failed attempts, each forced early by the retry the toolbar dot offers.
    // The fake's `close()` carries no event, so drop the socket the way X30 does.
    const drop = (s: FakeSocket) => {
      s.readyState = FakeSocket.CLOSED;
      const onclose: unknown = s.onclose;
      if (typeof onclose === 'function') onclose({ code: 1006 });
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      drop(socket);
      await turn();
      if (attempt < 2) retryConnection.value?.();
      socket = FakeSocket.instances.at(-1) ?? socket;
    }
    expect(connectionStatus.value).toBe('disconnected');
    expect(outageToasts().length).toBe(before + 1);

    // The next attempt is still available on demand, and opening clears the outage.
    retryConnection.value?.();
    const revived = FakeSocket.instances.at(-1);
    if (!revived || revived === socket) throw new Error('retry opened no new socket');
    revived.open();
    expect(connectionStatus.value).toBe('connected');
  });

  // Accept-then-drop at once: the backoff exponent must not reset on `open`, or
  // every cycle is a fresh 1s first attempt. Outage status, though, counts
  // failures since the last open, so a brief open reads as reconnecting.
  test('a socket that opens and drops at once keeps backing off instead of resetting', async () => {
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const drop = (s: FakeSocket) => {
      s.readyState = FakeSocket.CLOSED;
      const onclose: unknown = s.onclose;
      if (typeof onclose === 'function') onclose({ code: 1006 });
    };
    let socket = connect();
    socket.open();
    drop(socket);
    await turn();
    await Bun.sleep(1100);
    socket = FakeSocket.instances.at(-1) ?? socket;
    if (socket === FakeSocket.instances[0]) throw new Error('first backoff never retried');

    socket.open();
    drop(socket);
    await turn();
    // The second backoff is 2s: still no new socket after 1.1s.
    await Bun.sleep(1100);
    expect(FakeSocket.instances.at(-1)).toBe(socket);

    retryConnection.value?.();
    socket = FakeSocket.instances.at(-1) ?? socket;
    socket.open();
    drop(socket);
    await turn();
    expect(connectionStatus.value).toBe('connecting');
  });

  test('a socket that briefly opens after an outage drops to connecting, with no second outage toast', async () => {
    const outageToasts = () => toasts.value.filter((t) => t.message.startsWith('Unable to connect to the room'));
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const drop = (s: FakeSocket) => {
      s.readyState = FakeSocket.CLOSED;
      const onclose: unknown = s.onclose;
      if (typeof onclose === 'function') onclose({ code: 1006 });
    };
    const before = outageToasts().length;
    let socket = connect();
    for (let attempt = 0; attempt < 3; attempt++) {
      drop(socket);
      await turn();
      if (attempt < 2) retryConnection.value?.();
      socket = FakeSocket.instances.at(-1) ?? socket;
    }
    expect(connectionStatus.value).toBe('disconnected');
    expect(outageToasts().length).toBe(before + 1);

    retryConnection.value?.();
    socket = FakeSocket.instances.at(-1) ?? socket;
    socket.open();
    await Bun.sleep(1000);
    drop(socket);
    await turn();
    expect(connectionStatus.value).toBe('connecting');
    expect(outageToasts().length).toBe(before + 1);
  });

  // A close arriving for the socket just replaced must not tear down the socket that
  // replaced it: the timers and status those handlers clear are shared, module-level
  // state in everything but name.
  test('a stale socket close does not disconnect the socket that replaced it', async () => {
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const stale = connect();
    stale.open();
    stale.readyState = FakeSocket.CLOSED;
    const staleClose: unknown = stale.onclose;
    if (typeof staleClose === 'function') staleClose({ code: 1006 });
    await turn();
    retryConnection.value?.();
    const live = FakeSocket.instances.at(-1);
    if (!live || live === stale) throw new Error('retry opened no new socket');
    live.open();
    expect(connectionStatus.value).toBe('connected');

    // The replaced socket's close lands late, the way a real socket's can.
    if (typeof staleClose === 'function') staleClose({ code: 1006 });
    expect(connected.value).toBe(true);
    expect(connectionStatus.value).toBe('connected');
  });

  // A hidden tab's timers are throttled to once a minute, so the paced drain and the
  // debounced save both stall behind a tab switch — the queued ops simply sat there
  // until the tab came back, and were lost entirely if it was discarded meanwhile.
  test('hiding the tab does not burst past the drain budget to the open socket', async () => {
    const socket = connect();
    for (let i = 0; i < 900; i++) onChange.value?.({ type: 'op', op: op(`h${i}`) });
    socket.open();
    expect(sentOpIds(socket)).toHaveLength(800);

    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    }
    expect(sentOpIds(socket)).toHaveLength(800);
  });

  // flushQueue calls drain directly on hide; without clearing the pending drain
  // timer that forks a second chain refilling at twice the room's rate.
  test('hiding mid-drain does not fork a second drain chain', async () => {
    const socket = connect();
    for (let i = 0; i < 2000; i++) onChange.value?.({ type: 'op', op: op(`d${i}`) });
    socket.open();
    expect(sentOpIds(socket)).toHaveLength(800);

    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    }

    await Bun.sleep(2100);
    // One chain refills 150/s, so two refills by now; a forked chain would have sent 1400.
    expect(sentOpIds(socket).length).toBeGreaterThan(800);
    expect(sentOpIds(socket).length).toBeLessThanOrEqual(1100);
  });

  test('leaving with an open socket sends the over-budget remainder by REST, not in one burst', async () => {
    const posts: string[] = [];
    setGlobal('fetch', async (url: string, init?: RequestInit) => {
      posts.push(String(init?.body ?? url));
      return new Response('{}');
    });
    setAnnotationId('room-1');
    try {
      const queued = Array.from({ length: 900 }, (_, i) => op(`q${i}`));
      operations.value = queued;
      const socket = connect();
      for (const q of queued) onChange.value?.({ type: 'op', op: q });
      socket.open();
      expect(sentOpIds(socket)).toHaveLength(800);

      window.dispatchEvent(new Event('pagehide'));
      expect(sentOpIds(socket)).toHaveLength(800);
      expect(posts).toHaveLength(1);
      const ids = postedIds(posts.at(-1));
      expect(ids).toHaveLength(100);
      expect(ids.at(0)).toBe('q800');
      expect(ids.at(-1)).toBe('q899');
    } finally {
      resetRoomIdentity();
    }
  });

  // The REST post is a belt-and-braces copy (the room no-ops a resent op id), so it must
  // not consume the queue: update_op/undo/clear frames only ever travel over the socket,
  // and a bfcache-restored page still owes them.
  test('leaving on an open socket posts live ops by REST without dropping queued frames', async () => {
    const posts: string[] = [];
    setGlobal('fetch', async (url: string, init?: RequestInit) => {
      posts.push(String(init?.body ?? url));
      throw new Error('offline');
    });
    setAnnotationId('room-1');
    try {
      const queued = Array.from({ length: 900 }, (_, i) => op(`q${i}`));
      operations.value = queued;
      const socket = connect();
      for (const q of queued) onChange.value?.({ type: 'op', op: q });
      socket.open();
      expect(sentOpIds(socket)).toHaveLength(800);
      onChange.value?.({ type: 'update_op', opId: 'q0', patch: { text: 'edited' } });
      onChange.value?.({ type: 'undo', opId: 'q1' });
      onChange.value?.({ type: 'clear' });

      window.dispatchEvent(new Event('pagehide'));
      expect(posts).toHaveLength(1);
      expect(postedIds(posts.at(-1))).toHaveLength(100);
      expect(postedIds(posts.at(-1)).at(0)).toBe('q800');
      expect(sentOpIds(socket)).toHaveLength(800);

      // Every frame survives the failed post: the paced drain sends them over the socket.
      await Bun.sleep(1100);
      const ids = sentOpIds(socket);
      expect(ids).toHaveLength(900);
      expect(ids.at(-1)).toBe('q899');
      const tailTypes = socket.sent.slice(900).map((frame) => JSON.parse(frame).type);
      expect(tailTypes).toEqual(['update_op', 'undo', 'clear']);
    } finally {
      resetRoomIdentity();
    }
  });

  test('leaving the page saves an unjoined room at once instead of waiting out the debounce', async () => {
    resetRoomIdentity();
    const posts: string[] = [];
    setGlobal('fetch', async (url: string, init?: RequestInit) => {
      posts.push(String(init?.body ?? url));
      return new Response('{}');
    });
    operations.value = [op('A')];
    connect();
    onChange.value?.({ type: 'op', op: op('A') });
    expect(posts).toEqual([]);

    window.dispatchEvent(new Event('pagehide'));
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain('"A"');
  });

  test('leaving the page for a joined room sends only the queued ops still live locally', async () => {
    const posts: string[] = [];
    setGlobal('fetch', async (url: string, init?: RequestInit) => {
      posts.push(String(init?.body ?? url));
      return new Response('{}');
    });
    setAnnotationId('room-1');
    try {
      operations.value = [op('A'), op('B')];
      connect();
      onChange.value?.({ type: 'op', op: op('A') });
      onChange.value?.({ type: 'op', op: op('B') });
      onChange.value?.({ type: 'undo', opId: 'A' });
      operations.value = [op('B')];

      window.dispatchEvent(new Event('pagehide'));
      expect(postedIds(posts.at(-1))).toEqual(['B']);
    } finally {
      resetRoomIdentity();
    }
  });

  test('a room deleted under an open tab is not reconnected to, and nothing is saved back', async () => {
    resetRoomIdentity();
    const posts: string[] = [];
    setGlobal('fetch', async (url: string) => {
      posts.push(url);
      return new Response('{}');
    });
    const socket = connect();
    socket.open();
    socket.receive({ type: 'init', ops: [op('A')], peers: [] });
    socket.readyState = FakeSocket.CLOSED;
    const onclose: unknown = socket.onclose;
    if (typeof onclose === 'function') onclose({ code: ROOM_EXPIRED_CLOSE_CODE });

    expect(canEditFromRoom.value).toBe(false);
    expect(connectionStatus.value).toBe('disconnected');
    expect(retryConnection.value).toBeNull();
    onChange.value?.({ type: 'op', op: op('B') });
    window.dispatchEvent(new Event('pagehide'));
    // Past the first backoff step, where any other close would have opened a second socket.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(posts).toEqual([]);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  test('a room refused before it was ever joined keeps retrying, so local marks are not stranded', async () => {
    const socket = connect();
    socket.readyState = FakeSocket.CLOSED;
    const onclose: unknown = socket.onclose;
    if (typeof onclose === 'function') onclose({ code: ROOM_EXPIRED_CLOSE_CODE });
    expect(canEditFromRoom.value).not.toBe(false);
    retryConnection.value?.();
    expect(FakeSocket.instances).toHaveLength(2);
  });

  test('X30 a joined room gets no wholesale POST while its socket is down', async () => {
    const posts: string[] = [];
    setGlobal('fetch', async (url: string) => {
      posts.push(url);
      return new Response('{}');
    });
    setAnnotationId('room-1');
    try {
      const socket = connect();
      socket.open();
      socket.receive({ type: 'init', ops: [op('R')], peers: [] });

      // An abrupt drop: the base fake's `close()` carries no event, and the client reads its code.
      socket.readyState = FakeSocket.CLOSED;
      const onclose: unknown = socket.onclose;
      if (typeof onclose === 'function') onclose({ code: 1006 });

      onChange.value?.({ type: 'op', op: op('A') });
      await Bun.sleep(3100);
      expect(posts).toEqual([]);
    } finally {
      resetRoomIdentity();
    }
  });
});
