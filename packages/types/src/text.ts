/** Text helpers the frame agent needs without zod: everything else in `ops.ts` pulls it in. */

/** The handful of entities that actually turn up in copy. */
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

/**
 * Collapse runs of whitespace to a single space, trim, and decode entities.
 *
 * The decode matters for the same reason `FINGERPRINT_LEN` is shared: a browser
 * hands the client `Terms & Conditions`, while the server reads the raw HTML and
 * would keep `Terms &amp; Conditions`. Two spellings of one label means the text
 * fallback never resolves the element it was captured from — and an agent gets
 * asked to review `&amp;`.
 */
export function normalizeText(s: string): string {
  return s
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Length of the `text` fingerprint the client captures and re-anchors against. */
export const FINGERPRINT_LEN = 50;

const TASK_HEADING = '## Task';

/**
 * A reviewer's instruction above an element snapshot, in that order because an agent
 * reading the comment needs what was asked before the context. `bodyHeading` is what
 * `parse` splits on: the snapshot's own first heading.
 */
export const taskNote = {
  build: ({ task, body }: { task?: string; body: string }): string =>
    task ? `${TASK_HEADING}\n\n${task}\n\n${body}` : body,

  parse({ text, bodyHeading }: { text: string; bodyHeading: string }): { task: string | null; body: string } {
    const split = text.indexOf(bodyHeading);
    if (!text.startsWith(TASK_HEADING) || split <= 0) return { task: null, body: text };
    return { task: text.slice(TASK_HEADING.length, split).trim() || null, body: text.slice(split) };
  },
};

/** A moment in a video as people say it: `0:14`, `1:02:09`. */
export function videoClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
}
