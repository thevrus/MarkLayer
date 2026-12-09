/** The overlay's own element names. Kept free of the mount (Preact) so page-side code can test for them cheaply. */
export const OVERLAY_TAG = 'mark-layer';
/** The widget loader's own button. It is ours, so nothing may target it or photograph it. */
export const FEEDBACK_TAG = 'marklayer-feedback';
export const HOST_TAGS = [OVERLAY_TAG, FEEDBACK_TAG] as const;
const HOST_SELECTOR = HOST_TAGS.join(',');

export const isInsideMarkLayer = (el: Element): boolean => !!el.closest?.(HOST_SELECTOR);
