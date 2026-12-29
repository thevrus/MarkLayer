import type { SelectionRect } from '@marklayer/types/ops';

/** One box per line of text: a range reports every link and text node apart, some twice over. */
export function mergeLines(rects: readonly SelectionRect[]): SelectionRect[] {
  const lines: SelectionRect[] = [];
  for (const r of rects) {
    const mid = r.y + r.height / 2;
    const i = lines.findIndex((l) => mid > l.y && mid < l.y + l.height);
    const line = lines[i];
    if (!line) {
      lines.push(r);
      continue;
    }
    const x = Math.min(line.x, r.x);
    const y = Math.min(line.y, r.y);
    lines[i] = {
      x,
      y,
      width: Math.max(line.x + line.width, r.x + r.width) - x,
      height: Math.max(line.y + line.height, r.y + r.height) - y,
    };
  }
  return lines;
}
