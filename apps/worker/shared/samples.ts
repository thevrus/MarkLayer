import { hostedPagePath, uploadPath } from '@marklayer/brand/links';
import type { DrawOp } from '@marklayer/types/ops';

export type SampleKind = 'pdf' | 'image' | 'video' | 'html';

/**
 * The files behind the landing page's "try a sample" links, stored at a fixed upload id so every
 * part of the app sees an ordinary upload. A stored copy is never refreshed and `/f/` caches for
 * a year, so a changed file needs a new id. Drawn by `scripts/samples/`.
 */
export const SAMPLES: Record<SampleKind, { id: string; asset: string; contentType: string }> = {
  pdf: { id: 'sample-market-pdf--01', asset: '/samples/guide.pdf', contentType: 'application/pdf' },
  image: { id: 'sample-market-image01', asset: '/samples/poster.png', contentType: 'image/png' },
  video: { id: 'sample-market-video01', asset: '/samples/film.mp4', contentType: 'video/mp4' },
  html: { id: 'sample-market-html-01', asset: '/samples/page.txt', contentType: 'text/html' },
};

export const samplePath = (kind: SampleKind): string =>
  kind === 'html' ? hostedPagePath(SAMPLES[kind].id) : uploadPath(SAMPLES[kind].id);

/** The width a sample's board is locked to: the marks below are placed for it. */
export const SAMPLE_WIDTH = 1280;

const YUKI = { author: 'Yuki', color: '#7c3aed' };
const TOM = { author: 'Tom', color: '#c2410c' };

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the document viewer lays each page out at `SAMPLE_WIDTH`. */
const PAGES: Record<Exclude<SampleKind, 'html'>, Box[]> = {
  pdf: [
    { left: 0, top: 12, width: 1280, height: 904 },
    { left: 0, top: 940, width: 1280, height: 904 },
  ],
  image: [{ left: 0, top: 12, width: 1280, height: 800 }],
  video: [{ left: 71.5, top: 0, width: 1137, height: 640 }],
};

type Marks = { newId: () => string; now: number };

type Note = { author: string; color: string; num: number; text: string; videoTime?: number };

/**
 * Comments on a paginated document, placed by fractions of its page. One about an area gives its
 * box, not a drawn rectangle: a drawing would stay put where a tall window centres the image.
 */
function onPage({ box, page, newId, now }: { box: Box; page: number } & Marks) {
  const at = ({ x, y }: { x: number; y: number }) => ({ x: box.left + x * box.width, y: box.top + y * box.height });
  const comment = ({ x, y, ...rest }: Note & { x: number; y: number }) => ({
    ...rest,
    ...at({ x, y }),
    id: newId(),
    lineWidth: 4,
    device: 'desktop' as const,
    tool: 'comment' as const,
    ts: now,
    pdf: { page, x, y },
  });
  const area = ({ x, y, w, h, ...rest }: Note & { x: number; y: number; w: number; h: number }) => ({
    // The pin hangs on the box's top-right corner.
    ...comment({ ...rest, x: x + w, y }),
    region: { width: w * box.width, height: h * box.height },
    pdfEnd: { page, x, y: y + h },
  });
  return { comment, area };
}

function documentOps({ kind, ...marks }: { kind: Exclude<SampleKind, 'html'> } & Marks): DrawOp[] {
  const [first, second] = PAGES[kind].map((box, i) => onPage({ box, page: i + 1, ...marks }));
  if (!first) return [];
  switch (kind) {
    case 'pdf':
      return [
        first.comment({
          ...YUKI,
          num: 1,
          x: 0.56,
          y: 0.42,
          text: 'Can we say where to park the van? Reply here, or pick the comment tool and add your own anywhere.',
        }),
        ...(second
          ? [
              second.area({
                ...TOM,
                num: 2,
                x: 0.065,
                y: 0.564,
                w: 0.42,
                h: 0.037,
                text: 'This should be £75: £60 for the pitch, £15 for power.',
              }),
            ]
          : []),
      ];
    case 'image':
      return [
        first.comment({
          ...YUKI,
          num: 1,
          x: 0.9,
          y: 0.24,
          text: 'The date reads well from across the street. Reply here, or pick the comment tool and add your own anywhere.',
        }),
        first.area({
          ...TOM,
          num: 2,
          x: 0.71,
          y: 0.505,
          w: 0.215,
          h: 0.05,
          text: 'Too faint to read once printed. Use the cream, and go bigger.',
        }),
      ];
    case 'video':
      return [
        first.comment({
          ...YUKI,
          num: 1,
          x: 0.93,
          y: 0.3,
          videoTime: 0,
          text: 'Comments here belong to a moment. Press play, or pick a mark on the timeline to jump to it.',
        }),
        first.area({
          ...TOM,
          num: 2,
          x: 0.05,
          y: 0.19,
          w: 0.64,
          h: 0.3,
          videoTime: 4,
          text: 'The website says forty stalls. Which is right?',
        }),
        first.comment({ ...YUKI, num: 3, x: 0.06, y: 0.52, videoTime: 7, text: 'Add the start time here: 6pm.' }),
      ];
  }
}

function pageOps({ newId, now }: Marks): DrawOp[] {
  const note = ({
    selector,
    tag,
    offset,
    at,
    ...rest
  }: Note & {
    selector: string;
    tag: string;
    offset: { x: number; y: number };
    at: { x: number; y: number };
  }): DrawOp => ({
    ...rest,
    ...at,
    id: newId(),
    tool: 'comment',
    lineWidth: 4,
    device: 'desktop',
    ts: now,
    // The element decides where the pin lands; `at` only holds until the page has answered.
    target: { selector, tag, markdown: '', offsetX: offset.x, offsetY: offset.y },
  });
  return [
    note({
      ...YUKI,
      num: 1,
      selector: '#book',
      tag: 'a',
      offset: { x: 150, y: 28 },
      at: { x: 282, y: 374 },
      text: '"Click here" does not say what happens next. How about "See the stalls"? Reply here, or pick the comment tool and add your own anywhere.',
    }),
    note({
      ...TOM,
      num: 2,
      selector: '#closing',
      tag: 'p',
      offset: { x: 262, y: 14 },
      at: { x: 394, y: 985 },
      text: 'The top of the page says Friday 11 June. Fix this one.',
    }),
  ];
}

/** The comments a sample opens with, newly identified for each board. They point at mistakes planted in the files. */
export const sampleOps = ({ kind, newId, now }: { kind: SampleKind } & Marks): DrawOp[] =>
  kind === 'html' ? pageOps({ newId, now }) : documentOps({ kind, newId, now });
