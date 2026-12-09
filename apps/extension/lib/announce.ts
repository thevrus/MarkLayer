import { signal } from '@preact/signals';

/** What the always-mounted live region reads out. A region mounted with its text already inside is never announced. */
export const announcement = signal('');

let pending: ReturnType<typeof setTimeout> | undefined;
let queued: string[] = [];

/** Read `message` to screen readers, politely. Messages in the same tick are read together, none dropped. */
export function announce(message: string) {
  // Empty first, so the same words twice in a row still count as a change.
  announcement.value = '';
  queued.push(message);
  clearTimeout(pending);
  pending = setTimeout(() => {
    announcement.value = queued.join('. ');
    queued = [];
  }, 50);
}
