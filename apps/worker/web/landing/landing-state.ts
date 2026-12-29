import { signal } from '@preact/signals';

/** True while the embedded room's own toolbar is on screen, so the page's steps aside and only one ever shows. */
export const embedInView = signal(false);

export const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && 'ontouchstart' in window;

/** The live room needs a mouse and room to draw; below `sm` the page shows a still close-up instead. */
export const canEmbedRoom = () => !isMobileDevice() && window.matchMedia('(min-width: 640px)').matches;
