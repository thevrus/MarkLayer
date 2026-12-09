// DOM-change generation for anchor.ts's failed-resolution memo. A plain counter, not a signal: reads
// must never subscribe. Its own module so the web viewer's frame agent gets it without Preact.
let generation = 0;
export const anchorGeneration = (): number => generation;
export const bumpAnchorGeneration = (): void => {
  generation++;
};
