import { signal } from '@preact/signals';
import { nanoid } from 'nanoid';
import type { IdentityStore } from './host-config';

// Local user identity (random name + color per session). Exported so demo
// cursors (web FakeCursors) can pick collision-free spares from the same palette.
/** Tailwind's own names for these hexes — a swatch has to say what it is out loud. */
type Swatch = { hex: string; name: string; was: string };
/** Each `hex` holds white text at 4.5:1. `was` is the lighter shade it replaced, still saved in browsers. */
const CURSOR_SWATCHES: readonly [Swatch, ...Swatch[]] = [
  { hex: '#e11d48', name: 'Rose', was: '#f43f5e' },
  { hex: '#7c3aed', name: 'Violet', was: '#8b5cf6' },
  { hex: '#2563eb', name: 'Blue', was: '#3b82f6' },
  { hex: '#047857', name: 'Emerald', was: '#10b981' },
  { hex: '#b45309', name: 'Amber', was: '#f59e0b' },
  { hex: '#db2777', name: 'Pink', was: '#ec4899' },
  { hex: '#0e7490', name: 'Cyan', was: '#06b6d4' },
  { hex: '#4d7c0f', name: 'Lime', was: '#84cc16' },
  { hex: '#dc2626', name: 'Red', was: '#ef4444' },
  { hex: '#4f46e5', name: 'Indigo', was: '#6366f1' },
];
export const CURSOR_COLORS = CURSOR_SWATCHES.map((s) => s.hex);
/** A peer cursor that arrives without a colour. */
export const FALLBACK_PEER_COLOR = '#7c3aed';
const ADJECTIVES = [
  'Speedy',
  'Sneaky',
  'Cosmic',
  'Dizzy',
  'Funky',
  'Grumpy',
  'Jolly',
  'Lucky',
  'Mighty',
  'Noble',
  'Quirky',
  'Sleepy',
  'Wobbly',
  'Zappy',
  'Bouncy',
  'Fluffy',
  'Goofy',
  'Jazzy',
  'Rowdy',
  'Spicy',
  'Wacky',
  'Zippy',
  'Sassy',
  'Peppy',
  'Cranky',
] as const;
const ANIMALS = [
  'Axolotl',
  'Capybara',
  'Quokka',
  'Narwhal',
  'Pangolin',
  'Platypus',
  'Wombat',
  'Chinchilla',
  'Alpaca',
  'Lemur',
  'Ocelot',
  'Tapir',
  'Manatee',
  'Puffin',
  'Chameleon',
  'Hedgehog',
  'Flamingo',
  'Sloth',
  'Raccoon',
  'Penguin',
  'Octopus',
  'Gecko',
  'Toucan',
  'Otter',
] as const;
// Takes a non-empty array so the random index always yields a value.
function randomPick<T>(arr: readonly [T, ...T[]]): T {
  return arr[Math.floor(Math.random() * arr.length)] ?? arr[0];
}
export function cursorColorName(hex: string): string {
  return CURSOR_SWATCHES.find((s) => s.hex === hex.toLowerCase())?.name ?? hex.toUpperCase();
}

export function randomUserName(): string {
  return `${randomPick(ADJECTIVES)} ${randomPick(ANIMALS)}`;
}

/** Whether `randomUserName` could have rolled it: a placeholder, not a name somebody chose. */
export function isRandomUserName(name: string): boolean {
  const [adjective, animal, ...rest] = name.split(' ');
  return rest.length === 0 && ADJECTIVES.some((a) => a === adjective) && ANIMALS.some((a) => a === animal);
}

/** Stable across reloads and rooms, unlike the per-connection peer id, so an op
 *  written last week still points at the person who wrote it. */
let clientId = nanoid();
export const userName = signal(randomUserName());
export const userColor = signal<string>(randomPick(CURSOR_SWATCHES).hex);
/**
 * Identity is read on every cursor label, avatar and new comment, so it is
 * exposed as an object of signal-backed getters rather than as two bare
 * signals: a rename repaints everything that shows it, and no call site has to
 * learn a `.value`. Write through `setUserName` / `setUserColor` — assigning to
 * these properties does nothing.
 */
export const localUser = {
  get name() {
    return userName.value;
  },
  get color() {
    return userColor.value;
  },
  /** Not a signal: it settles at `initHost`, before anything renders, and never changes after. */
  get id() {
    return clientId;
  },
};
/**
 * The signature every annotation carries. One helper because the two fields have
 * to travel together: a tool that sets `author` but forgets `authorId` still
 * type-checks, and a later rename silently stops following that tool's work.
 */
export const signedBy = () => ({ author: localUser.name, authorId: localUser.id });

/** Made in this browser. An op with no `authorId` is nobody's. */
export const isOwnOp = (op: object): boolean =>
  'authorId' in op && typeof op.authorId === 'string' && op.authorId === localUser.id;

let store: IdentityStore | undefined;

/** Picks up who this is, where the host keeps that. Without a store the identity lasts the page load. */
export function hydrateIdentity(identityStore: IdentityStore | undefined) {
  store = identityStore;
  if (!store) return;
  const saved = store.load();
  if (saved.name) userName.value = saved.name;
  const renewed = CURSOR_SWATCHES.find((s) => s.was === saved.color)?.hex;
  if (saved.color) userColor.value = renewed ?? saved.color;
  if (saved.id) clientId = saved.id;
  // Persist on first visit so name, color and id stay stable
  store.save({
    name: saved.name ? null : userName.value,
    color: saved.color && !renewed ? null : userColor.value,
    id: saved.id ? null : clientId,
  });
}

export function saveIdentity(identity: { name: string } | { color: string }) {
  store?.save(identity);
}

/** Long enough to swallow a burst of keystrokes, short enough to still read as live. */
export const PROFILE_SETTLE_MS = 200;
let profileTimer: ReturnType<typeof setTimeout>;

/** Tell the room who this is now, at once or once a burst of edits has settled. */
export function announceProfile({ settleMs = 0 }: { settleMs?: number } = {}) {
  clearTimeout(profileTimer);
  const send = () => onProfileChange.value?.(userName.value, userColor.value);
  if (settleMs) profileTimer = setTimeout(send, settleMs);
  else send();
}

export function setUserColor(c: string) {
  if (c === userColor.value) return;
  userColor.value = c;
  saveIdentity({ color: c });
  // Discrete, so it goes out at once — and it carries the name too, which makes
  // any name broadcast still settling redundant.
  announceProfile();
}

export const onProfileChange = signal<((name: string, color: string) => void) | null>(null);
