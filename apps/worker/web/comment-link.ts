import { operations } from '@ext/lib/ops';
import type { DrawOp } from '@ext/lib/types';
import { effect } from '@preact/signals';

/** The hash param a comment deep link rides on: `#c=<op id>`. */
const PARAM = 'c';

const paramsOf = (hash: string) => new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);

/** The comment id a hash links to, or null when it links to none (or is malformed). */
export function parseCommentHash(hash: string): string | null {
  return paramsOf(hash).get(PARAM) || null;
}

/**
 * The hash with its comment param set to `id`, or dropped for null. Other params
 * (today only boot's `#error=self`) pass through untouched; empty means no hash.
 */
export function withCommentHash({ hash, id }: { hash: string; id: string | null }): string {
  const params = paramsOf(hash);
  if (id) params.set(PARAM, id);
  else params.delete(PARAM);
  const body = params.toString();
  return body ? `#${body}` : '';
}

/**
 * What the URL sync does when focus changes: `write` is the new hash, or null to leave the URL alone.
 * A pending deep link owns the hash until its op lands, else the first null focus at boot erases it.
 */
export function commentHashSync({
  hash,
  focused,
  pending,
}: {
  hash: string;
  focused: string | null;
  pending: string | null;
}): { write: string | null; pending: string | null } {
  if (pending && (!focused || focused === pending)) return { write: null, pending };
  // Comparing the param, not the string, keeps a hash we don't own exactly as it was.
  if (parseCommentHash(hash) === focused) return { write: null, pending: null };
  return { write: withCommentHash({ hash, id: focused }), pending: null };
}

/** The full `href` with its hash pointing at one comment — what a copied deep link carries. */
export function urlWithComment({ href, id }: { href: string; id: string }): string {
  const url = new URL(href);
  url.hash = withCommentHash({ hash: url.hash, id });
  return url.toString();
}

/**
 * Calls `onFound` once, when an op with `id` is in the room. Ops arrive over the
 * socket after load, so a deep link waits here instead of racing the sync.
 * The returned dispose stops the watch; a fired watch disposes itself.
 */
export function whenCommentAppears({ id, onFound }: { id: string; onFound: (op: DrawOp) => void }): () => void {
  let dispose: (() => void) | undefined;
  let fired = false;
  dispose = effect(() => {
    if (fired) return;
    const op = operations.value.find((o) => o.id === id);
    if (!op) return;
    fired = true;
    onFound(op);
    // Undefined only when the op was already there and this first run is still
    // inside `effect(...)`; the stop after creation below covers that path.
    dispose?.();
  });
  if (fired) dispose();
  return () => {
    fired = true;
    dispose();
  };
}
