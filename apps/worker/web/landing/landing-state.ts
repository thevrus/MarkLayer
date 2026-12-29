import { prefersReducedMotion } from '@ext/lib/media';
import { signal } from '@preact/signals';

/** True while the embedded room's own toolbar is on screen, so the page's steps aside and only one ever shows. */
export const embedInView = signal(false);

export const isMobileDevice = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && 'ontouchstart' in window;

/** The visitor pressed pause: every looping piece of the page rests until they press play. */
export const motionPaused = signal(false);

/** Read in render, so a component re-runs its loop when the page is paused or played. */
export const isStill = () => motionPaused.value || prefersReducedMotion();

/** The live room needs a mouse and room to draw; below `sm` the page shows a still close-up instead. */
export const canEmbedRoom = () => !isMobileDevice() && window.matchMedia('(min-width: 640px)').matches;
