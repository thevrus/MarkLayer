import { track } from '@ext/lib/analytics';
import { getCommentMeta } from '@ext/lib/comment-meta';
import { signedBy } from '@ext/lib/identity';
import { commentCounter, rootComments } from '@ext/lib/ops';
import { color, lineWidth } from '@ext/lib/prefs';
import { getCommentStatus } from '@ext/lib/status-ui';
import type { CommentOp } from '@ext/lib/types';
import { isClosed, type SelectionRect } from '@marklayer/types/ops';
import { computed, effect, signal } from '@preact/signals';
import { nanoid } from 'nanoid';
import type { PageCheck, PageFinding } from '../../shared/frame-protocol';
import { anchorJob } from '../anchor-jobs';
import { INFO_PANEL_WIDTH } from '../DockedPanel';
import { frameViewport } from '../iframeOverlay';
import { pageUrl } from '../projects';
import { infoPanelOpen, showInfoPanel } from '../ui-state';
import { cssScale, deviceMode, frameRect, pushDeviceOp } from '../viewer-state';
import { viewerLink } from './viewerLink';

type Rule = PageFinding['issue']['rule'];

export const RULE_LABELS: Record<Rule, string> = {
  image: 'Images that did not load',
  alt: 'Images with no alt text',
  contrast: 'Low contrast text',
  heading: 'Skipped heading levels',
};
/** Rules in the order the list shows them. */
export const RULES = ['image', 'alt', 'contrast', 'heading'] as const satisfies readonly Rule[];

/** The comment a finding becomes, whole enough for an agent that sees nothing but these words. */
export function findingText({ issue }: Pick<PageFinding, 'issue'>): string {
  switch (issue.rule) {
    case 'image':
      return 'This image did not load here. Check it on the live site: the file may be missing, or its host may block other sites from showing it.';
    case 'alt':
      return 'This image has no alt text. Describe what it shows, or use alt="" if it is only decoration.';
    case 'contrast': {
      const more = issue.count - 1;
      const others = more > 0 ? ` ${more} more ${more === 1 ? 'place uses' : 'places use'} the same colours.` : '';
      return `Low contrast: ${issue.fg} on ${issue.bg} is ${issue.ratio}:1, and text this size needs ${issue.needed}:1.${others}`;
    }
    case 'heading':
      return `Heading level skipped: this h${issue.level} follows an h${issue.above}. Use h${issue.above + 1}, and style it to the size you want.`;
  }
}

/** One finding on one line, for a list already grouped by rule. */
export function findingLabel({ issue, target }: PageFinding): string {
  const file = 'file' in issue ? issue.file : undefined;
  const words = target.visibleText || target.attributes?.alt || file || target.selector;
  return issue.rule === 'heading' ? `h${issue.above} to h${issue.level}: ${words}` : words;
}

type CheckState =
  | { phase: 'idle' | 'running' | 'failed' | 'blank' }
  | { phase: 'done'; findings: PageFinding[]; total: number; partial: boolean };

/** Lives in this tab alone: nothing reaches the room until somebody pins it. */
export const pageCheck = signal<CheckState>({ phase: 'idle' });
/** The box drawn on the page around the finding last opened, in document px. */
export const shownFinding = signal<{ finding: PageFinding; box: SelectionRect; covered: boolean } | null>(null);
/** The details panel lies over the page's left edge; a finding under it needs the page moved clear. */
export const findingClearance = computed(() => infoPanelOpen.value && shownFinding.value?.covered === true);
/** Whether the section is open. Shared, because ⌘K opens it too. */
export const checkSectionOpen = signal(false);

/** A page with nothing on it to read is not a page with nothing wrong. */
export function checkState(result: PageCheck | null): CheckState {
  if (!result) return { phase: 'failed' };
  if (result.blank) return { phase: 'blank' };
  const { findings, total, partial } = result;
  return { phase: 'done', findings, total, partial };
}

let run = 0;

export async function runPageCheck() {
  const mine = ++run;
  shownFinding.value = null;
  pageCheck.value = { phase: 'running' };
  const result = await viewerLink.check();
  // The page or the width changed while it ran, so this describes something no longer on screen.
  if (mine !== run) return;
  pageCheck.value = checkState(result);
  track('page_checked', {
    found: result?.total ?? null,
    partial: result?.partial ?? null,
    blank: result?.blank ?? null,
  });
}

export function openPageCheck() {
  checkSectionOpen.value = true;
  showInfoPanel.value = true;
  void runPageCheck();
}

/** Findings belong to one page at one width; either changing makes them somebody else's. */
export function wirePageCheck(): () => void {
  let seen: string | null = null;
  return effect(() => {
    const key = `${deviceMode.value} ${pageUrl.value}`;
    if (seen !== null && seen !== key) {
      run++;
      pageCheck.value = { phase: 'idle' };
      shownFinding.value = null;
    }
    seen = key;
  });
}

/** Scrolls to a finding and boxes it, wherever the page has moved it to since. */
export async function showFinding({ finding, scrollTo }: { finding: PageFinding; scrollTo: (y: number) => void }) {
  const { target, x, y } = finding;
  const at = await viewerLink.resolve(anchorJob({ id: 'check', target, docX: x, docY: y }));
  const width = (target.rect?.width ?? 0) * (at?.scaleX ?? 1);
  const height = (target.rect?.height ?? 0) * (at?.scaleY ?? 1);
  const box = { x: at?.x ?? x, y: at?.y ?? y, width, height };
  const left = (frameRect.peek()?.left ?? 0) + box.x * cssScale.peek();
  // Stays once moved: measured again from there it would look clear, and the page would jump back and forth.
  shownFinding.value = { finding, box, covered: findingClearance.peek() || left < INFO_PANEL_WIDTH };
  scrollTo(at?.y ?? y);
}

const pinKey = ({ selector, text }: { selector?: string; text: string }) => `${selector} ${text}`;

/** Open comments by what they say and where, so a finding already pinned, by anyone, says so and a deleted one does not. */
const pinned = computed(
  () =>
    new Map(
      rootComments.value
        .filter((op) => !isClosed(getCommentStatus(op)))
        .map((op) => [pinKey({ selector: op.target?.selector, text: op.text }), op]),
    ),
);
export const pinOf = (finding: PageFinding): CommentOp | undefined =>
  pinned.value.get(pinKey({ selector: finding.target.selector, text: findingText(finding) }));

export function pinFinding(finding: PageFinding) {
  const { target, x, y, issue } = finding;
  const outcome = pushDeviceOp({
    id: nanoid(),
    tool: 'comment',
    num: commentCounter.value + 1,
    text: findingText(finding),
    x,
    y,
    color: color.value,
    lineWidth: lineWidth.value,
    ts: Date.now(),
    ...signedBy(),
    status: 'open',
    meta: getCommentMeta(),
    target,
    captureViewport: frameViewport(),
  });
  if (outcome !== 'refused') track('page_finding_pinned', { rule: issue.rule });
}
