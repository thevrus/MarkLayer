/**
 * The DOM half of freezing, with no app state: the web viewer's frame agent runs it inside a
 * proxied page, where importing `freeze.ts` would drag the overlay mount (and Preact) in with it.
 */

const STYLE_ID = 'ml-freeze-animations';
const FREEZE_CSS = '*, *::before, *::after { animation-play-state: paused !important; }';

const frozenContexts = new WeakMap<Document, Animation[]>();

/** `skip` leaves an animation running: the extension's own toolbar, say. */
export function freezeDom({ doc, skip }: { doc: Document; skip?: (anim: Animation) => boolean }) {
  if (frozenContexts.has(doc)) return;
  if (doc.head && !doc.getElementById(STYLE_ID)) {
    const s = doc.createElement('style');
    s.id = STYLE_ID;
    s.textContent = FREEZE_CSS;
    doc.head.appendChild(s);
  }

  const paused: Animation[] = [];
  for (const anim of doc.getAnimations()) {
    if (skip?.(anim)) continue;
    if (anim.playState !== 'running') continue;
    try {
      anim.pause();
      paused.push(anim);
    } catch {
      /* animation may have finished between getAnimations() and pause() */
    }
  }

  for (const m of doc.querySelectorAll<HTMLMediaElement>('video, audio')) {
    if (!m.paused) m.pause();
  }

  frozenContexts.set(doc, paused);
}

export function thawDom(doc: Document) {
  const paused = frozenContexts.get(doc);
  if (!paused) return;
  doc.getElementById(STYLE_ID)?.remove();
  for (const anim of paused) {
    try {
      anim.play();
    } catch {
      /* animation may have been removed while frozen */
    }
  }
  frozenContexts.delete(doc);
}
