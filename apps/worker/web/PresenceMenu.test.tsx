import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import type { Peer } from '@ext/lib/types';
import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register({ url: 'https://marklayer.test/s/room' });

// Vite aliases React for the bundles; keyed by the path Base UI resolves, as in the extension tests.
const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
const compat = await import('preact/compat');
const jsxRuntime = await import('preact/jsx-runtime');
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);

const { render } = await import('preact');
const { act } = await import('preact/test-utils');
const { localUser } = await import('@ext/lib/identity');
const { departedPeers, peers } = await import('@ext/lib/presence');
const { PresenceMenu } = await import('./PresenceMenu');
const { follow, followingPeer, onFollowScroll } = await import('./ui-state');

const host = document.createElement('div');
document.body.appendChild(host);

const royce: Peer = {
  id: 'p-royce',
  uid: 'u-royce',
  name: 'Royce',
  color: '#e11d48',
  cursor: { x: 10, y: 20 },
  lastSeen: Date.now(),
};
const claude: Peer = {
  id: 'mcp-claude-code-s1',
  uid: 'claude-code',
  name: 'claude-code',
  color: '#d97757',
  cursor: null,
  lastSeen: Date.now(),
};

function show() {
  act(() => render(<PresenceMenu />, host));
}

function resetRoom() {
  act(() => render(null, host));
  peers.value = new Map();
  departedPeers.value = [];
  follow(null);
  onFollowScroll.value = null;
}

// Other suites share these signals in the same process, so start from an empty
// room rather than trusting the last suite's leftovers — and leave one behind.
beforeEach(resetRoom);
afterEach(resetRoom);

afterAll(async () => {
  host.remove();
  await GlobalRegistrator.unregister();
});

test('alone, with nobody departed either, there is no control at all', () => {
  show();
  expect(host.querySelector('button')).toBeNull();
  expect(host.textContent).toBe('');
});

test('the stack is the trigger, and no readout counts the room', () => {
  peers.value = new Map([
    [royce.id, royce],
    [claude.id, claude],
  ]);
  show();

  const trigger = host.querySelector('button');
  expect(trigger?.getAttribute('aria-label')).toBe('Who is in this room');
  // One avatar per peer in the stack; the popup itself is closed.
  expect(host.querySelectorAll('.ml-avatar').length).toBe(2);
  expect(host.textContent).not.toContain('online');
});

test('open, it lists peers first and you last, with the note beside the name', () => {
  peers.value = new Map([
    [royce.id, royce],
    [claude.id, claude],
  ]);
  departedPeers.value = [{ id: 'p-gone', name: 'Gone Person', color: '#0ea5e9', leftAt: Date.now() - 300_000 }];
  show();

  act(() => {
    host.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });

  const text = document.body.textContent ?? '';
  expect(text).toContain('Royce');
  expect(text).toContain('active now');
  expect(text).toContain('Claude');
  expect(text).toContain('connected');
  expect(text).toContain(`${localUser.name} (you)`);
  expect(text).toContain('Recently left');
  expect(text).toContain('left 5 minutes ago');
  expect(text.indexOf('Royce')).toBeLessThan(text.indexOf('(you)'));

  // The note sits inline after the name, not on a right-aligned edge of its own.
  const rows = [...document.querySelectorAll('button')].filter((b) => b.textContent?.includes('Royce'));
  expect(rows).toHaveLength(1);
  expect(rows[0].textContent).toContain('Royce active now');
});

test('a row with a live cursor follows that peer when pressed', () => {
  peers.value = new Map([[royce.id, royce]]);
  const scrolled: number[] = [];
  onFollowScroll.value = (y) => scrolled.push(y);
  show();

  act(() => {
    host.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  const row = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Royce'));
  expect(row).toBeTruthy();

  act(() => {
    row?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  expect(followingPeer.value).toBe(royce.id);
  expect(scrolled).toEqual([20]);
});
