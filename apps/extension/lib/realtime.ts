import { parseOps } from '@marklayer/types/ops';
import {
  clientMsgSchema,
  ROOM_ERROR_READ_ONLY,
  ROOM_LOCKED_CLOSE_CODE,
  type ServerMsg,
  SOCKET_BURST,
  SOCKET_REFILL_PER_S,
  serverMsgSchema,
} from '@marklayer/types/wire';
import { effect, signal } from '@preact/signals';
import { nanoid } from 'nanoid';
import { track } from './analytics';
import { announceAgentFix, syncAgentFixes } from './checkFix';
import { host } from './host-config';
import { FALLBACK_PEER_COLOR, localUser, onProfileChange } from './identity';
import { mergeOps } from './mergeOps';
import { applyChange, onChange, operations } from './ops';
import { color } from './prefs';
import { clearDeparture, connectionStatus, noteDeparture, onCursorMove, peers } from './presence';
import { isJoinedRoom } from './room-id';
import { canEditFromRoom, forcedReadonly } from './session-rights';
import { toast } from './toasts';
import type { Peer } from './types';

export const connected = signal(false);
/** Unix timestamp (seconds) when the annotation was first created */
export const createdAt = signal<number | null>(null);
/** Unix timestamp (seconds) when the annotation expires (null = never) */
export const expiresAt = signal<number | null>(null);
/** Whether someone has claimed this link, which exempts it from the idle window. */
export const isOwned = signal(false);

/** Annotation metadata received from server init */
export const serverUrl = signal<string | null>(null);
export const serverWidth = signal<number | null>(null);

/** Offline-queue flush pacing, derived from the room's per-socket budget with a margin for live traffic. */
const DRAIN_BURST = SOCKET_BURST * 0.8;
const DRAIN_SLICE = SOCKET_REFILL_PER_S * 0.75;
/** How long a socket may sit in CONNECTING before it counts as failed. */
const CONNECT_TIMEOUT_MS = 10_000;
/** Failed attempts before an outage is called disconnected (and said out loud) instead of connecting. */
const OUTAGE_ATTEMPTS = 3;
/** How long a socket must live to count as recovered; resetting on `open` alone cycled accept-then-drop at the 1s floor. */
const STABLE_SOCKET_MS = 30_000;

/** Exposed so voice room can send signaling messages through the same WS */
export const wsSend = signal<((msg: unknown) => void) | null>(null);
/** Callback for incoming WebRTC signaling messages */
export const onRtcMessage = signal<((msg: { type: string; from: string; [k: string]: unknown }) => void) | null>(null);
/** Forces the next connection attempt now, instead of at the backoff's pace. Set while a room is joined. */
export const retryConnection = signal<(() => void) | null>(null);
/** ICE servers bundled into the WS init message — used by useVoiceRoom. */
export const turnIceServers = signal<RTCIceServer[] | null>(null);

function isIceServerArray(v: unknown): v is RTCIceServer[] {
  return Array.isArray(v) && v.every((s) => !!s && typeof s === 'object' && 'urls' in s);
}

function urlsKey(urls: string | string[]): string {
  return Array.isArray(urls) ? urls.join('|') : urls;
}
function iceServersEqual(a: RTCIceServer[] | null, b: RTCIceServer[]): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const serverA = a[i];
    const serverB = b[i];
    // Unreachable given the length check — narrows past `noUncheckedIndexedAccess`.
    if (!serverA || !serverB) return false;
    if (
      urlsKey(serverA.urls) !== urlsKey(serverB.urls) ||
      serverA.username !== serverB.username ||
      serverA.credential !== serverB.credential
    ) {
      return false;
    }
  }
  return true;
}

export const localPeerId = nanoid();

/** Stale cursor threshold — hide cursors older than 5s */
const STALE_MS = 5000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/**
 * One socket frame, or null for one we cannot read. A bad TURN list is not such a
 * frame: `init` carries the room, so it costs this session voice relays, never the ops.
 */
function parseServerMsg(data: string): ServerMsg | null {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return null;
  }
  const parsed = serverMsgSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  if (!isRecord(raw) || raw.type !== 'init') return null;
  const { iceServers: _dropped, ...room } = raw;
  const retried = serverMsgSchema.safeParse(room);
  return retried.success ? retried.data : null;
}

/**
 * Timestamped cursor samples used for client-side interpolation. Lives outside
 * the `peers` signal so the rAF render loop in CursorLayer reads it without
 * forcing a Preact re-render on every packet. Buffer size is small (3) — we
 * only need previous + current + a tiny lookahead margin.
 */
export interface CursorSample {
  x: number;
  y: number;
  t: number;
}

export const peerCursorSamples = new Map<string, CursorSample[]>();
function pushCursorSample(peerId: string, x: number, y: number) {
  const buf = peerCursorSamples.get(peerId) ?? [];
  buf.push({ x, y, t: performance.now() });
  if (buf.length > 3) buf.shift();
  peerCursorSamples.set(peerId, buf);
}

/** Sends the click to peers; the clicker's own ripple is not drawn. */
export const emitRipple = signal<((x: number, y: number) => void) | null>(null);

/** What the caller adds to the transport. A host with nothing to add passes none. */
export interface ConnectRoomHooks {
  /** Every frame, after the transport has applied it: how a host reacts to room facts only it understands. */
  onMessage?: (msg: ServerMsg) => void;
  /** The room refused this session for want of its password, or a password change ended it. */
  onLocked?: () => void;
}

export interface ConnectRoomOptions {
  roomId: string;
  /** Absolute http(s) origin the WebSocket and REST fallback are built against, e.g. `https://marklayer.app`. */
  origin: string;
  hooks?: ConnectRoomHooks;
}

/** Opens the realtime WebSocket for one room and wires every signal that drives it.
 * Returns a teardown that undoes all of it; call it exactly once. */
export function connectRoom({ roomId, origin, hooks = {} }: ConnectRoomOptions): () => void {
  if (!roomId) return () => {};

  let destroyed = false;
  let initReceived = false;

  let ws: WebSocket | null = null;
  let retries = 0;
  const pending: string[] = [];
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let drainTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let pongTimeout: ReturnType<typeof setTimeout> | null = null;
  let connectTimer: ReturnType<typeof setTimeout> | null = null;
  /** The outage toast has had its say until a socket lives stable. */
  let outageToastShown = false;
  /** Failures since the last successful open: drives outage status/toast, unlike `retries`. */
  let outageAttempts = 0;
  /** Drain pacing tokens for the current socket, refilled per second while a queue waits. */
  let drainTokens = DRAIN_BURST;
  /** When the current socket opened, for the stable-socket reset in `onclose`. */
  let socketOpenedAt = 0;

  /** Everything tied to one socket's life. A closed socket and a teardown both end here. */
  function stopSocketTimers() {
    if (pingTimer) clearInterval(pingTimer);
    if (pongTimeout) clearTimeout(pongTimeout);
    if (drainTimer) clearTimeout(drainTimer);
    if (connectTimer) clearTimeout(connectTimer);
    pingTimer = pongTimeout = drainTimer = connectTimer = null;
    socketOpenedAt = 0;
    connected.value = false;
  }

  // The room closes a socket past its burst budget, and an offline guide drag alone
  // can queue more, so a long queue goes out in paced slices.
  function drain({ socket }: { socket: WebSocket }) {
    // A direct call (flushQueue on hide) must not fork a second timer chain alongside the pending one.
    if (drainTimer) clearTimeout(drainTimer);
    drainTimer = null;
    if (socket.readyState !== WebSocket.OPEN) return;
    const count = Math.min(pending.length, Math.floor(drainTokens));
    drainTokens -= count;
    for (const msg of pending.splice(0, count)) socket.send(msg);
    if (pending.length > 0) {
      drainTimer = setTimeout(() => {
        drainTokens = Math.min(DRAIN_BURST, drainTokens + DRAIN_SLICE);
        drain({ socket });
      }, 1000);
    }
  }

  // Debounced REST API save as fallback persistence. Never for a joined room: the room
  // merges this bare array, so a stale list would bring back what the others deleted.
  // Not `canPushSnapshot`, which is false for every socket and would end the fallback
  // for the owner it exists for. Refused, the ops stay queued for the reconnect.
  /** Browsers refuse a keepalive body past 64 KiB outright, so a larger one goes as a plain POST. */
  const KEEPALIVE_MAX_BYTES = 60_000;

  function postOps({ ops, leaving }: { ops: unknown[]; leaving: boolean }) {
    const body = JSON.stringify(ops);
    const keepalive = leaving && new TextEncoder().encode(body).length < KEEPALIVE_MAX_BYTES;
    return fetch(`${origin}/api/${roomId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive,
    }).catch(() => null);
  }

  async function saveNow({ leaving }: { leaving: boolean }) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    const res = await postOps({ ops: operations.value, leaving });
    if (!res?.ok && !destroyed && !connected.peek()) connectionStatus.value = 'disconnected';
  }

  function scheduleSave() {
    if (isJoinedRoom()) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow({ leaving: false }), 3000);
  }

  /** The queued ops still live locally: a bare-array REST save adds but never removes, so an undone op must not ride back in. */
  function queuedLiveOps(messages: string[]) {
    const live = new Set(operations.peek().map((o) => o.id));
    return messages.flatMap((msg) => {
      let raw: unknown;
      try {
        raw = JSON.parse(msg);
      } catch {
        return [];
      }
      const parsed = clientMsgSchema.safeParse(raw);
      return parsed.success && parsed.data.type === 'op' && live.has(parsed.data.op.id) ? [parsed.data.op] : [];
    });
  }

  /**
   * The tab is hiding or going away, where timers stall or stop. An open socket
   * drains only within budget (the room closes past it); on leaving, the queued
   * remainder goes by REST. A down socket: whole list unjoined, live queued ops joined.
   */
  function flushQueue({ leaving }: { leaving: boolean }) {
    if (destroyed) return;
    if (ws?.readyState === WebSocket.OPEN) {
      drain({ socket: ws });
      if (leaving && pending.length > 0) {
        // Post without consuming: the room no-ops a resent op id, so the queued frames
        // (update_op/undo/clear travel only over the socket) stay for a bfcache restore.
        const queued = queuedLiveOps(pending);
        if (queued.length > 0) void postOps({ ops: queued, leaving });
      }
      return;
    }
    if (isJoinedRoom()) {
      if (!leaving || pending.length === 0) return;
      const queued = queuedLiveOps(pending);
      if (queued.length > 0) void postOps({ ops: queued, leaving });
      return;
    }
    if (saveTimer) void saveNow({ leaving });
  }

  const onHidden = () => {
    if (document.hidden) flushQueue({ leaving: false });
  };
  const onPagehide = () => flushQueue({ leaving: true });
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', onPagehide);

  // Periodically hide stale cursors (but keep peers in the map for presence)
  // Skip pruning while tab is hidden — browser throttles timers and WS messages
  // queue, so cursors would falsely appear stale. Bump lastSeen on visibility
  // restore so peers aren't immediately pruned.
  const pruneInterval = setInterval(() => {
    if (document.hidden || peers.value.size === 0) return;
    const now = Date.now();
    let changed = false;
    const next = new Map<string, Peer>();
    for (const [id, peer] of peers.value) {
      if (peer.cursor && now - peer.lastSeen > STALE_MS) {
        next.set(id, { ...peer, cursor: null });
        peerCursorSamples.delete(id);
        changed = true;
      } else {
        next.set(id, peer);
      }
    }
    if (changed) peers.value = next;
  }, 2000);
  const onVisible = () => {
    if (document.hidden || peers.value.size === 0) return;
    const now = Date.now();
    const next = new Map(peers.value);
    for (const [id, peer] of next) {
      next.set(id, { ...peer, lastSeen: now });
    }
    peers.value = next;
  };
  document.addEventListener('visibilitychange', onVisible);

  function handleMessage(msg: ServerMsg) {
    switch (msg.type) {
      case 'init': {
        // Only the first init is an arrival. A silent reconnect replays the
        // same room, and announcing it again would re-toast every mention.
        const arriving = !initReceived;
        initReceived = true;
        // Merged on arrival too, not just on reconnect: the extension always
        // carries local marks, and replacing would bin them.
        // Unread ops are dropped here, not merged: one from a newer client must not reach the renderer.
        const remote = parseOps(msg.ops);
        operations.value = mergeOps({ local: operations.value, remote });
        syncAgentFixes({ arriving });
        if (arriving) host.capabilities.fx?.arrived({ ops: remote, room: roomId });
        if (msg.createdAt != null) createdAt.value = msg.createdAt;
        if (msg.expiresAt != null) expiresAt.value = msg.expiresAt;
        if (typeof msg.owned === 'boolean') isOwned.value = msg.owned;
        if (typeof msg.canEdit === 'boolean') canEditFromRoom.value = msg.canEdit;
        if (msg.url) serverUrl.value = msg.url;
        if (msg.width) serverWidth.value = msg.width;
        if (isIceServerArray(msg.iceServers)) turnIceServers.value = msg.iceServers;
        if (msg.peers) {
          const map = new Map<string, Peer>();
          for (const p of msg.peers) {
            if (p.id !== localPeerId) {
              map.set(p.id, { ...p, cursor: null, lastSeen: Date.now() });
            }
          }
          peers.value = map;
          for (const id of map.keys()) clearDeparture(id);
        }
        break;
      }
      case 'op':
        if (applyChange({ type: 'op', op: msg.op }, { origin: 'remote' })) {
          announceAgentFix(msg.op.id);
          host.capabilities.fx?.opReceived({ op: msg.op, room: roomId });
        }
        break;
      case 'update_op':
        if (applyChange({ type: 'update_op', opId: msg.opId, patch: msg.patch }, { origin: 'remote' })) {
          announceAgentFix(msg.opId);
        }
        break;
      case 'undo':
        applyChange({ type: 'undo', opId: msg.opId }, { origin: 'remote' });
        break;
      case 'clear':
        applyChange({ type: 'clear' }, { origin: 'remote' });
        break;
      case 'error':
        // The room rejected an edit rather than trusting the toolbar to stay
        // hidden — a stale client, or a race with the owner flipping access.
        if (msg.code === ROOM_ERROR_READ_ONLY) {
          canEditFromRoom.value = false;
          toast('This link is view-only', { type: 'info' });
        }
        break;
      case 'access': {
        // The owner flipped the link while this tab was open.
        const wasReadonly = canEditFromRoom.value === false;
        canEditFromRoom.value = msg.canEdit;
        if (msg.canEdit === wasReadonly && !forcedReadonly.peek()) {
          toast(msg.canEdit ? 'You can edit this link again' : 'This link is now view-only', { type: 'info' });
        }
        break;
      }
      case 'pong':
        if (pongTimeout) {
          clearTimeout(pongTimeout);
          pongTimeout = null;
        }
        break;
      case 'ripple':
        host.capabilities.fx?.ripple({
          peerId: msg.peerId,
          color: msg.color || FALLBACK_PEER_COLOR,
          x: msg.x,
          y: msg.y,
        });
        break;
      case 'cursor': {
        const prev = peers.value;
        const existing = prev.get(msg.peerId);
        const updated = existing
          ? {
              ...existing,
              cursor: { x: msg.x, y: msg.y },
              tool: msg.tool,
              drawingColor: msg.drawingColor || existing.drawingColor,
              lastSeen: Date.now(),
            }
          : {
              id: msg.peerId,
              name: msg.name || 'Anonymous',
              color: msg.color || FALLBACK_PEER_COLOR,
              drawingColor: msg.drawingColor,
              cursor: { x: msg.x, y: msg.y },
              tool: msg.tool,
              lastSeen: Date.now(),
            };
        const next = new Map(prev);
        next.set(msg.peerId, updated);
        peers.value = next;
        pushCursorSample(msg.peerId, msg.x, msg.y);
        break;
      }
      case 'peer_join': {
        const map = new Map(peers.value);
        const p = msg.peer;
        if (p.id !== localPeerId) {
          const isNew = !map.has(p.id);
          map.set(p.id, {
            id: p.id,
            uid: p.uid,
            name: p.name,
            color: p.color,
            drawingColor: p.drawingColor,
            cursor: null,
            lastSeen: Date.now(),
          });
          peers.value = map;
          clearDeparture(p.id);
          if (isNew) {
            host.capabilities.fx?.peerJoined(p.name);
          }
        }
        break;
      }
      case 'peer_leave': {
        const leaving = peers.value.get(msg.peerId);
        const map = new Map(peers.value);
        map.delete(msg.peerId);
        peers.value = map;
        peerCursorSamples.delete(msg.peerId);
        if (leaving) {
          noteDeparture({ id: leaving.id, name: leaving.name, color: leaving.color, leftAt: Date.now() });
          host.capabilities.fx?.peerLeft(leaving.name);
        }
        break;
      }
      case 'profile': {
        const existing = peers.value.get(msg.peerId);
        if (existing) {
          const next = new Map(peers.value);
          next.set(msg.peerId, {
            ...existing,
            name: msg.name || existing.name,
            color: msg.color || existing.color,
            drawingColor: msg.drawingColor || existing.drawingColor,
          });
          peers.value = next;
        }
        break;
      }
      case 'rtc_offer':
      case 'rtc_answer':
      case 'rtc_ice':
        if (typeof msg.from === 'string') onRtcMessage.value?.({ ...msg, from: msg.from });
        break;
      case 'ice_refresh':
        // Server-pushed TURN credential rotation. The voice engine's effect
        // on `turnIceServers` calls setConfiguration() on every active PC;
        // skip the write when the URL set is identical to avoid thrashing
        // during ICE flapping (one peer's restart triggers refresh-for-all).
        if (isIceServerArray(msg.iceServers) && !iceServersEqual(turnIceServers.peek(), msg.iceServers)) {
          turnIceServers.value = msg.iceServers;
        }
        break;
    }
  }

  function connect() {
    if (destroyed) return;
    const originUrl = new URL(origin);
    const protocol = originUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      peerId: localPeerId,
      // Announced alongside the per-session peer id so peers can address each
      // other across reconnects — this is what a mention points at.
      uid: localUser.id,
      name: localUser.name,
      color: localUser.color,
      drawingColor: color.peek(),
    });
    // An outage stays labelled disconnected across attempts; only a fresh
    // socket's first tries read as connecting.
    connectionStatus.value = outageAttempts >= OUTAGE_ATTEMPTS ? 'disconnected' : 'connecting';
    const socket = new WebSocket(`${protocol}//${originUrl.host}/ws/${roomId}?${params}`);
    ws = socket;
    // A handshake that stalls never fires `error` or `close`, so without this the
    // room sat on "connecting" forever and the retry loop below never ran. Closing
    // the stalled socket lands in the same `onclose` path as any other failure.
    connectTimer = setTimeout(() => {
      if (ws === socket && socket.readyState === WebSocket.CONNECTING) socket.close();
    }, CONNECT_TIMEOUT_MS);

    socket.onopen = () => {
      // A replaced socket's late events must not clear the timers or status of its replacement.
      if (ws !== socket) return;
      if (connectTimer) clearTimeout(connectTimer);
      connectTimer = null;
      outageAttempts = 0;
      connected.value = true;
      connectionStatus.value = 'connected';
      // `retries` (the backoff exponent) resets only in `onclose` after a stable
      // socket, so a server dropping every socket at once still backs off.
      track('realtime_connected', { attempt: retries });
      socketOpenedAt = Date.now();
      drainTokens = DRAIN_BURST;
      drain({ socket });
      pingTimer = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send('{"type":"ping"}');
          pongTimeout = setTimeout(() => {
            socket.close();
          }, 5000);
        }
      }, 15000);
    };

    socket.onmessage = (e) => {
      if (ws !== socket) return;
      const msg = parseServerMsg(e.data);
      if (!msg) return;
      handleMessage(msg);
      hooks.onMessage?.(msg);
    };

    socket.onclose = (event) => {
      if (ws !== socket) return;
      const lived = socketOpenedAt > 0 && Date.now() - socketOpenedAt >= STABLE_SOCKET_MS;
      stopSocketTimers();
      ws = null;
      if (lived) {
        retries = 0;
        outageToastShown = false;
      }
      // Password-protected and this session is not (or no longer) unlocked: retrying cannot help.
      if (event.code === ROOM_LOCKED_CLOSE_CODE) {
        connectionStatus.value = 'disconnected';
        hooks.onLocked?.();
        return;
      }
      if (!destroyed) {
        const delay = Math.min(1000 * 2 ** retries, 10000);
        retries++;
        outageAttempts++;
        // Only the first attempt of an outage: the backoff caps at 10s and never
        // gives up, so an event per retry is unbounded — and `realtime_connected`
        // already carries the attempt count for outages that recover.
        if (retries === 1) track('realtime_reconnecting');
        // Past a few attempts this is an outage, not a blip: say disconnected (the
        // red state) and say it in words once, instead of pulsing amber forever
        // while marks silently queue. Retrying carries on regardless.
        if (outageAttempts >= OUTAGE_ATTEMPTS) {
          connectionStatus.value = 'disconnected';
          if (!outageToastShown) {
            outageToastShown = true;
            toast('Unable to connect to the room — retrying automatically. Your marks are saved on this device.', {
              type: 'error',
              duration: 6000,
            });
          }
        } else connectionStatus.value = 'connecting';
        retryTimer = setTimeout(connect, delay);
      } else {
        connectionStatus.value = 'disconnected';
      }
    };

    socket.onerror = () => {
      if (ws === socket) socket.close();
    };
  }

  /**
   * Retry now, not at the backoff's pace. A socket still connecting or open has
   * nothing to retry — its own timeout or close will land here in due course.
   */
  function retryNow() {
    if (destroyed || (ws && ws.readyState !== WebSocket.CLOSED)) return;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    connect();
  }
  retryConnection.value = retryNow;

  connect();

  const sendMsg = (msg: unknown) => {
    const str = JSON.stringify(msg);
    // While a queue drains, new messages wait behind it so the room applies them in order.
    if (ws?.readyState === WebSocket.OPEN && pending.length === 0) {
      ws.send(str);
      return;
    }
    pending.push(str);
    if (ws?.readyState !== WebSocket.OPEN) scheduleSave();
  };

  onChange.value = sendMsg;
  onProfileChange.value = (name: string, identityColor: string) =>
    sendMsg({ type: 'profile', name, color: identityColor, drawingColor: color.peek() });
  wsSend.value = sendMsg;

  // A swatch pick is a presence fact too: the room's dots follow it without
  // waiting for the next cursor move. The first run only seeds `previous`.
  let previousDrawingColor = color.peek();
  const stopDrawingColorWatch = effect(() => {
    const next = color.value;
    if (next === previousDrawingColor) return;
    previousDrawingColor = next;
    sendMsg({ type: 'profile', drawingColor: next });
  });

  // Throttled cursor sending (50 ms = 20 Hz). Visual smoothness comes from
  // the rAF interpolator in CursorLayer reading peerCursorSamples, not from
  // CSS — bumping this interval needs no transition retuning.
  let cursorTimer: ReturnType<typeof setTimeout> | null = null;
  onCursorMove.value = (x: number, y: number, tool: string) => {
    if (cursorTimer) return;
    cursorTimer = setTimeout(() => {
      cursorTimer = null;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'cursor', x, y, tool, drawingColor: color.peek() }));
      }
    }, 50);
  };

  emitRipple.value = (x: number, y: number) => {
    // Only peers see the ripple; the clicker doesn't need their own click visualized.
    // Skip the offline queue — a click event has no value once peers have moved on.
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ripple', x, y }));
    }
  };

  /** The one way out: every timer, listener and hook this connection set. Safe to call twice. */
  function disconnect() {
    if (destroyed) return;
    destroyed = true;
    connectionStatus.value = null;
    // Access is per room: leaving a view-only one must not hold local work read-only.
    canEditFromRoom.value = undefined;
    onChange.value = null;
    onCursorMove.value = null;
    onProfileChange.value = null;
    stopDrawingColorWatch();
    emitRipple.value = null;
    if (retryConnection.peek() === retryNow) retryConnection.value = null;
    host.capabilities.fx?.reset();
    peerCursorSamples.clear();
    wsSend.value = null;
    turnIceServers.value = null;
    clearInterval(pruneInterval);
    document.removeEventListener('visibilitychange', onVisible);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', onPagehide);
    stopSocketTimers();
    for (const timer of [cursorTimer, saveTimer, retryTimer]) {
      if (timer) clearTimeout(timer);
    }
    // Drop stale handlers BEFORE close so any in-flight messages from the old
    // room don't leak into operations after the user has switched pages.
    if (ws) {
      ws.onmessage = null;
      ws.onopen = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
    }
    peers.value = new Map();
  }

  return disconnect;
}
