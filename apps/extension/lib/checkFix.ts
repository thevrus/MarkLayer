import { agentLabel, isAgentAuthored } from '@marklayer/types/agents';
import { resolveOpStatus } from '@marklayer/types/ops';
import { signal } from '@preact/signals';
import { announce } from './announce';
import { comments, getReplies, rootComments, setOpStatus } from './ops';
import type { CommentOp } from './types';

export interface AgentFix {
  agent: string;
  /** The agent's latest reply, which `marklayer_resolve` posts as the summary of what changed. */
  summary: string;
}

/**
 * A thread an agent closed and nobody has signed off on. `resolve` stamps no resolver,
 * so the closer is read off the thread: resolved, with the agent's reply as the last word.
 */
export function agentFix({ op, replies }: { op: CommentOp; replies: CommentOp[] }): AgentFix | null {
  if (resolveOpStatus(op) !== 'resolved') return null;
  const last = replies.at(-1);
  if (!last || !isAgentAuthored(last) || !last.author) return null;
  return { agent: agentLabel(last.author), summary: last.text };
}

/** The thread whose reply box should open and take focus ("Not fixed"). */
export const replyRequest = signal<string | null>(null);

/** One "Check it" press. Each host settles it its own way: the viewer reloads the frame, the extension only scrolls. */
export const checkRequest = signal<string | null>(null);

/** The annotation whose pin is lit after a check, so the eye lands on it. */
export const flashedId = signal<string | null>(null);
const FLASH_MS = 1800;
let flashTimer: ReturnType<typeof setTimeout> | undefined;

export function flashAnnotation(id: string) {
  clearTimeout(flashTimer);
  flashedId.value = id;
  flashTimer = setTimeout(() => {
    flashedId.value = null;
  }, FLASH_MS);
}

/** Inline because the ring takes the pin's own colour, which is data, not a token. */
export const flashRing = ({ id, color }: { id: string; color: string }) =>
  flashedId.value === id ? { boxShadow: `0 0 0 3px var(--ds-background-100), 0 0 0 6px ${color}` } : undefined;

/** Reopen and hand the human the reply box; the agent sees both through its watch. */
export function reportNotFixed(opId: string) {
  setOpStatus(opId, 'open');
  replyRequest.value = opId;
}

/** `approved` is "the person who asked confirmed the fix" (see `marklayer_list`), so no new status is needed. */
export const confirmFixed = (opId: string) => setOpStatus(opId, 'approved');

const announcedFixes = new Set<string>();

/** Track one thread's fix state; a fix not heard before is read out when `say`. Reopening re-arms it. */
function noteFix({ root, say }: { root: CommentOp; say: boolean }) {
  const fix = agentFix({ op: root, replies: getReplies(root.id) });
  if (!fix) {
    announcedFixes.delete(root.id);
    return;
  }
  if (announcedFixes.has(root.id)) return;
  announcedFixes.add(root.id);
  if (say) announce(`${fix.agent} resolved a comment: ${fix.summary}`);
}

/** On a room snapshot: a first load marks every fix as heard, a reconnect reads out the ones that landed meanwhile. */
export function syncAgentFixes({ arriving }: { arriving: boolean }) {
  for (const root of rootComments.value) noteFix({ root, say: !arriving });
}

/** Mark every thread an agent has already closed as heard, so loading a room reads none of them out. */
export function seedAgentFixes() {
  syncAgentFixes({ arriving: true });
}

/** After a remote change to `opId`: if it completed an agent's fix, say so once per fix. Sighted users get the banner. */
export function announceAgentFix(opId: string) {
  const changed = comments.value.find((o) => o.id === opId);
  const rootId = changed?.parentId ?? changed?.id;
  const root = rootComments.value.find((o) => o.id === rootId);
  if (root) noteFix({ root, say: true });
}
