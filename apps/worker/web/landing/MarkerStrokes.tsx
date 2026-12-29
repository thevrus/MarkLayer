/** Drawn 1:1 for a 1440px screen; the box stretches them, so they run edge to edge at any width. */
const STROKES = [
  { color: '#ffe45c', d: 'M-242 153C79 80 239 252 597 190S1250 80 1706 203' },
  { color: '#ffb3c7', d: 'M-242 400C153 326 473 499 893 400S1435 314 1706 412' },
  { color: '#a9dcff', d: 'M-242 634C202 573 621 708 1016 622S1472 573 1706 647' },
];

/** Three passes of the highlighter: what the product does, at the size of the page. */
export function MarkerStrokes({ class: extra }: { class: string }) {
  return (
    <svg class={extra} viewBox="0 0 1440 788" preserveAspectRatio="none" fill="none" aria-hidden="true">
      {STROKES.map(({ color, d }) => (
        <path key={color} d={d} stroke={color} stroke-width={185} />
      ))}
    </svg>
  );
}
