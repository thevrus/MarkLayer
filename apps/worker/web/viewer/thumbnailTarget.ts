/**
 * The room whose card this page pictures: always the page itself. A project's row
 * is the first page its owner holds, which need not be page 0, and the capture
 * only uploads for ids the dashboard lists.
 */
export function thumbnailTarget({
  project,
  pages,
  pageIdx,
  annotation,
}: {
  project: string | null;
  pages: readonly { id: string }[];
  pageIdx: number;
  annotation: string;
}): string | null {
  if (project) return pages[pageIdx]?.id ?? null;
  return annotation || null;
}
