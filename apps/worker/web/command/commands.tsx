import { Icon, type IconName } from '@ext/lib/icons';
import { copyOpenAnnotations, openAnnotationTotal, operations } from '@ext/lib/ops';
import { cycleTheme, nextTheme, theme } from '@ext/lib/prefs';
import { getCommentStatus, STATUS_LABELS } from '@ext/lib/status-ui';
import { timeAgo } from '@ext/lib/time';
import { elementToolsUnavailable, selectTool } from '@ext/lib/tool-state';
import { SHORTCUTS, TOOL_DEFS, TOOLS, toolLabel } from '@ext/lib/tools';
import { toggleUiHidden, uiHidden } from '@ext/lib/ui-state';
import { isClosed } from '@marklayer/types/ops';
import { TOOL_CATALOG } from '@marklayer/types/tools';
import { Columns3, Expand, MessageSquare, MonitorCog, Moon, Sun } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { capture } from '../analytics';
import { collectAnnotationItems, itemAnchor, itemLabel, opBody } from '../annotationItems';
import { currentPageIdx, pageUrl, projectPages, switchPage } from '../projects';
import { shareRoom } from '../share-room';
import { openSupportCard } from '../support-ui';
import { showAnnotationPanel, showBoard, showInfoPanel } from '../ui-state';
import { openAnnotation, setBoardOpen } from '../viewer-actions';
import { compactChrome, isReadonly, viewerZoom } from '../viewer-state';
import type { Searchable } from './search';

export const GROUPS = [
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
const barGlyph = (Glyph: typeof Sun) => <Glyph size={16} strokeWidth={1.5} aria-hidden="true" />;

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
    keywords: `${TOOL_CATALOG[tool].label} tool`,
    glyph: glyph(tool),
    hint: SHORTCUTS[tool],
    run: () => selectTool({ tool, via: 'palette' }),
  }));
}

const THEME_GLYPH = { light: Sun, dark: Moon, system: MonitorCog } as const;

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
      glyph: barGlyph(Columns3),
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
      title: `Switch to ${nextTheme(theme.value)} theme`,
      keywords: 'dark light system appearance',
      glyph: barGlyph(THEME_GLYPH[nextTheme(theme.value)]),
      run: () => {
        cycleTheme();
        capture('theme_changed', { theme: theme.value });
      },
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

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

function pageCommands(): Command[] {
  const current = currentPageIdx.value;
  return projectPages.value.flatMap((page, i): Command[] => {
    if (i === current || !page.url) return [];
    return [
      {
        id: `page:${page.id}`,
        group: 'pages',
        title: shortUrl(page.url),
        keywords: page.url,
        glyph: glyph('globe'),
        run: () => switchPage(i),
      },
    ];
  });
}

/** Every row the panel can show, in the order an empty query lists them. Reads signals, so call it in render. */
export function buildCommands(scrollTo: (y: number) => void): Command[] {
  return [...annotationCommands(scrollTo), ...toolCommands(), ...actionCommands(), ...pageCommands()];
}
