import { Icon, type IconName } from '@ext/lib/icons';
import { copyOpenAnnotations, openAnnotationTotal, operations, setOpPriority, setOpStatus } from '@ext/lib/ops';
import { nextTheme, theme } from '@ext/lib/prefs';
import { PRIORITY_LEVELS, PRIORITY_META } from '@ext/lib/priority';
import { getCommentStatus, STATUS_LABELS } from '@ext/lib/status-ui';
import { timeAgo } from '@ext/lib/time';
import { copyText } from '@ext/lib/toasts';
import { elementToolsUnavailable, selectTool } from '@ext/lib/tool-state';
import { SHORTCUTS, TOOL_DEFS, TOOLS, toolLabel } from '@ext/lib/tools';
import { toggleUiHidden, uiHidden } from '@ext/lib/ui-state';
import { displayUrl } from '@marklayer/brand/links';
import { isClosed } from '@marklayer/types/ops';
import { TOOL_CATALOG } from '@marklayer/types/tools';
import { Expand, MessageSquare, PanelLeft, ScanSearch, SquareKanban } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { collectAnnotationItems, itemAnchor, itemLabel, opBody } from '../annotationItems';
import { urlWithComment } from '../comment-link';
import { currentPageIdx, pageUrl, projectPages, switchPage } from '../projects';
import { shareRoom } from '../share-room';
import { openSupportCard } from '../support-ui';
import { switchTheme, THEMES } from '../theme-ui';
import { focusedAnnotationId, showAnnotationPanel, showBoard, showInfoPanel } from '../ui-state';
import { documentPages, pagesPanelOpen, togglePagesPanel } from '../viewer/documentPages';
import { openPageCheck } from '../viewer/pageCheck';
import { openAnnotation, setBoardOpen } from '../viewer-actions';
import { compactChrome, isReadonly, viewerZoom } from '../viewer-state';
import type { Searchable } from './search';

export const GROUPS = [
  { id: 'comment', label: 'This comment' },
  { id: 'annotations', label: 'Annotations' },
  { id: 'tools', label: 'Tools' },
  { id: 'actions', label: 'Actions' },
  { id: 'pages', label: 'Pages' },
] as const;
export type CommandGroup = (typeof GROUPS)[number]['id'];

export interface Command extends Searchable {
  id: string;
  group: CommandGroup;
  glyph: ComponentChildren;
  /** The row's right edge: a shortcut, a status, a time. */
  hint?: string;
  run: () => void;
}

const glyph = (name: IconName) => <Icon name={name} size={16} strokeWidth={1.5} />;
/** The top bar draws these with lucide directly; the row matches the button it stands in for. */
const barGlyph = (Glyph: typeof SquareKanban) => <Glyph size={16} strokeWidth={1.5} aria-hidden="true" />;

/** The comment's own pin, as the panel draws it, so a row is recognisable as the mark on the page. */
function CommentDisc({ color, num, closed }: { color: string; num: number; closed: boolean }) {
  return (
    <span
      class="w-4 h-4 rounded-full text-white text-micro font-medium tabular-nums grid place-items-center"
      style={{ background: closed ? 'var(--ds-gray-700)' : color }}
    >
      {num}
    </span>
  );
}

function annotationCommands(scrollTo: (y: number) => void): Command[] {
  return collectAnnotationItems().map((item): Command => {
    const label = itemLabel(item);
    const body = item.kind === 'text' ? item.op.text : opBody(item.op);
    const shared = {
      id: item.op.id,
      group: 'annotations' as const,
      title: body || label,
      run: () => {
        openAnnotation(item.op.id);
        scrollTo(itemAnchor(item).y);
      },
    };
    if (item.kind !== 'comment') return { ...shared, keywords: label, glyph: glyph(item.kind), hint: label };
    const status = getCommentStatus(item.op);
    return {
      ...shared,
      keywords: `${label} ${item.op.author ?? ''} ${STATUS_LABELS[status]}`,
      glyph: <CommentDisc color={item.op.color} num={item.op.num} closed={isClosed(status)} />,
      // Open is the resting state; only a change from it is worth the space.
      hint: status === 'open' ? timeAgo(item.op.ts) : STATUS_LABELS[status],
    };
  });
}

function toolCommands(): Command[] {
  // A phone gets two tools and no toolbar, and a guest cannot draw at all.
  if (isReadonly.value || compactChrome.value) return [];
  return TOOLS.filter((t) => !(elementToolsUnavailable.value && TOOL_DEFS[t].readsElements)).map((tool) => ({
    id: `tool:${tool}`,
    group: 'tools',
    title: toolLabel(tool),
    keywords: `${TOOL_CATALOG[tool].label} ${toolLabel(tool)} tool ${TOOL_CATALOG[tool].aliases ?? ''}`,
    glyph: glyph(tool),
    hint: SHORTCUTS[tool],
    run: () => selectTool({ tool, via: 'palette' }),
  }));
}

function actionCommands(): Command[] {
  const writable = !isReadonly.value;
  const all: (Command | false)[] = [
    writable && {
      id: 'share',
      group: 'actions',
      title: 'Share link',
      keywords: 'copy url invite',
      glyph: glyph('share'),
      run: () => void shareRoom(),
    },
    {
      id: 'panel',
      group: 'actions',
      title: showAnnotationPanel.value ? 'Hide annotation list' : 'Show annotation list',
      keywords: 'comments sidebar panel',
      glyph: barGlyph(MessageSquare),
      run: () => {
        showAnnotationPanel.value = !showAnnotationPanel.peek();
      },
    },
    {
      id: 'board',
      group: 'actions',
      title: showBoard.value ? 'Close board' : 'Open board',
      keywords: 'triage kanban status',
      glyph: barGlyph(SquareKanban),
      hint: '⌘B',
      run: () => setBoardOpen({ open: !showBoard.peek(), via: 'palette' }),
    },
    openAnnotationTotal.value > 0 && {
      id: 'copy-ai',
      group: 'actions',
      title: 'Copy all open for AI',
      keywords: 'annotations prompt agent claude cursor markdown export',
      glyph: glyph('copy'),
      run: () => copyOpenAnnotations({ ops: operations.peek(), url: pageUrl.peek() }),
    },
    {
      id: 'details',
      group: 'actions',
      title: showInfoPanel.value ? 'Hide page details' : 'Show page details',
      keywords: 'info',
      glyph: glyph('info'),
      run: () => {
        showInfoPanel.value = !showInfoPanel.peek();
      },
    },
    !compactChrome.value &&
      !elementToolsUnavailable.value && {
        id: 'check-page',
        group: 'actions',
        title: 'Check this page',
        keywords: 'audit scan accessibility a11y alt text contrast broken images headings',
        glyph: barGlyph(ScanSearch),
        run: openPageCheck,
      },
    !compactChrome.value &&
      documentPages.value.length > 0 && {
        id: 'thumbnails',
        group: 'actions',
        title: pagesPanelOpen.value ? 'Hide page thumbnails' : 'Show page thumbnails',
        keywords: 'pdf pages sidebar preview',
        glyph: barGlyph(PanelLeft),
        run: () => {
          togglePagesPanel();
        },
      },
    {
      id: 'zoom',
      group: 'actions',
      title: 'Fit page to window',
      keywords: 'zoom reset',
      glyph: barGlyph(Expand),
      hint: '⌘0',
      run: () => {
        viewerZoom.value = 'auto';
      },
    },
    {
      id: 'theme',
      group: 'actions',
      title: `Switch to ${THEMES[nextTheme(theme.value)].label.toLowerCase()} theme`,
      keywords: 'dark light system appearance',
      glyph: barGlyph(THEMES[nextTheme(theme.value)].Icon),
      run: switchTheme,
    },
    {
      id: 'hide-ui',
      group: 'actions',
      title: uiHidden.value ? 'Show interface' : 'Hide interface',
      keywords: 'chrome focus present',
      glyph: glyph(uiHidden.value ? 'eye' : 'eyeOff'),
      hint: '⌘/',
      run: toggleUiHidden,
    },
    {
      id: 'support',
      group: 'actions',
      title: 'Support MarkLayer',
      keywords: 'donate sponsor',
      glyph: glyph('heart'),
      run: () => openSupportCard('menu'),
    },
  ];
  return all.filter((c): c is Command => c !== false);
}

function pageCommands(): Command[] {
  const current = currentPageIdx.value;
  return projectPages.value.flatMap((page, i): Command[] => {
    if (i === current || !page.url) return [];
    return [
      {
        id: `page:${page.id}`,
        group: 'pages',
        title: displayUrl(page.url),
        keywords: page.url,
        glyph: glyph('globe'),
        run: () => switchPage(i),
      },
    ];
  });
}

/**
 * What can be done to the comment in focus, first in the palette because it is
 * the one already on screen. A guest keeps only the copy: everything else writes.
 */
function focusedCommentCommands(): Command[] {
  const op = operations.value.find((o) => o.id === focusedAnnotationId.value);
  if (op?.tool !== 'comment') return [];
  const writable = !isReadonly.value;
  const rows: Command[] = [];
  if (writable) {
    const status = getCommentStatus(op);
    const closed = isClosed(status);
    rows.push({
      id: 'comment:status',
      group: 'comment',
      title: closed ? 'Reopen comment' : 'Resolve comment',
      keywords: `status ${STATUS_LABELS[status]}`,
      glyph: glyph('check'),
      hint: STATUS_LABELS[status],
      run: () => setOpStatus(op.id, closed ? 'open' : 'resolved'),
    });
    // Same set and order as PriorityMenu: none first, then most urgent down.
    rows.push({
      id: 'comment:priority:none',
      group: 'comment',
      title: 'No priority',
      keywords: 'priority clear',
      glyph: glyph('check'),
      hint: (op.priority ?? null) === null ? '✓' : undefined,
      run: () => setOpPriority({ opId: op.id, priority: null }),
    });
    for (const level of [...PRIORITY_LEVELS].reverse()) {
      const meta = PRIORITY_META[level];
      const LevelIcon = meta.Icon;
      rows.push({
        id: `comment:priority:${level}`,
        group: 'comment',
        title: `Priority: ${meta.label}`,
        keywords: `priority ${meta.label}`,
        glyph: <LevelIcon size={16} strokeWidth={1.5} style={{ color: meta.color }} aria-hidden="true" />,
        hint: op.priority === level ? '✓' : undefined,
        run: () => setOpPriority({ opId: op.id, priority: level }),
      });
    }
  }
  rows.push({
    id: 'comment:copy-link',
    group: 'comment',
    title: 'Copy link to comment',
    keywords: 'deep link share url',
    glyph: glyph('link'),
    run: () => copyText(urlWithComment({ href: location.href, id: op.id }), 'Link copied'),
  });
  // The shared formatter only carries open comments, so a closed one would copy nothing.
  if (writable && !isClosed(getCommentStatus(op))) {
    rows.push({
      id: 'comment:copy-ai',
      group: 'comment',
      title: 'Copy for AI',
      keywords: 'prompt agent export this comment',
      glyph: glyph('copy'),
      run: () => copyOpenAnnotations({ ops: [op], url: pageUrl.peek() }),
    });
  }
  return rows;
}

/** Every row the panel can show, in the order an empty query lists them. Reads signals, so call it in render. */
export function buildCommands(scrollTo: (y: number) => void): Command[] {
  return [
    ...focusedCommentCommands(),
    ...annotationCommands(scrollTo),
    ...toolCommands(),
    ...actionCommands(),
    ...pageCommands(),
  ];
}
