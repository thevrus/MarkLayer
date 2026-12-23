import { signal } from '@preact/signals';
import { freezeDom, thawDom } from './freeze-dom';
import { isInsideMarkLayer } from './overlay-mount';

/**
 * Pause-the-page utility for inspection workflows. While frozen:
 *  • CSS animations on the document are paused via `animation-play-state: paused`.
 *  • WAAPI animations targeting page elements are `.pause()`d (and resumed on thaw).
 *  • Currently-playing `<video>` / `<audio>` elements are paused (not auto-resumed —
 *    surprising the user with sound on thaw is worse than making them click play).
 *
 * Animations rooted in our extension's shadow DOM (the toolbar / panels) are skipped.
 * Document-level CSS doesn't pierce shadow boundaries, so the CSS rule is safe by
 * default; the WAAPI loop filters explicitly because `document.getAnimations()`
 * returns animations across the whole document tree, shadow trees included.
 *
 * Both the host document and the web-preview iframe document can be frozen
 * independently — `freezeDocument` / `thawDocument` are document-scoped, and
 * each context tracks the animations it paused so thaw resumes only what it
 * paused (instead of waking up animations that were already idle).
 */

export const animationsFrozen = signal(false);

/** Marks a layer whose animation is how it follows the page's scroll: paused, its marks would drift off the page. */
export const SCROLL_PLANE_ATTR = 'data-scroll-plane';

function isExtensionAnimation(anim: Animation): boolean {
  const target = (anim.effect as KeyframeEffect | null)?.target;
  if (!(target instanceof Element)) return false;
  if (target.hasAttribute(SCROLL_PLANE_ATTR)) return true;
  const root = target.getRootNode();
  if (root instanceof ShadowRoot && isInsideMarkLayer(root.host)) return true;
  return isInsideMarkLayer(target);
}

export const freezeDocument = (doc: Document) => freezeDom({ doc, skip: isExtensionAnimation });
export const thawDocument = thawDom;

export function toggleAnimationsFrozen() {
  const next = !animationsFrozen.value;
  animationsFrozen.value = next;
  if (next) freezeDocument(document);
  else thawDocument(document);
}
