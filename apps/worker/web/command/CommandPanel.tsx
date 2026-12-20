import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { portalContainer } from '@ext/lib/portal';
import { cn } from '@marklayer/ui/cn';
import { type ReadonlySignal, type Signal, useComputed, useSignal } from '@preact/signals';
import { Search } from 'lucide-preact';
import { type ComponentChildren, createContext, type TargetedKeyboardEvent } from 'preact';
import { useContext, useMemo } from 'preact/hooks';
import { capture } from '../analytics';
import { showCommandPanel } from '../ui-state';
import { useViewerFrame } from '../viewerFrame';
import { buildCommands, type Command, type CommandGroup, GROUPS } from './commands';
import { rankItems } from './search';

/** ⌥1–⌥9, not ⌘: the browser keeps ⌘1–9 for switching tabs. */
const QUICK_PICKS = 9;
const ALL = 'all';
type Filter = CommandGroup | typeof ALL;
const ALL_CHIP = { id: ALL, label: 'All' } as const;
const isFilter = (v: unknown): v is Filter => v === ALL || GROUPS.some((g) => g.id === v);

function Key({ children }: { children: string }) {
  return <span class="text-(--ds-gray-1000) font-medium">{children}</span>;
}

/** The footer's legend. Plain glyphs, not boxed keycaps: five boxes in a row would outweigh the list. */
function Legend() {
  return (
    <div class="flex items-center gap-panel h-9 px-panel border-t border-(--ds-gray-alpha-400) text-mini text-(--ds-gray-900) select-none">
      <span>
        <Key>↑↓</Key> Move
      </span>
      <span>
        <Key>↵</Key> Select
      </span>
      <span>
        <Key>Tab</Key> Filter
      </span>
      <span class="max-sm:hidden">
        <Key>⌥1–9</Key> Jump
      </span>
      <span class="ml-auto">
        <Key>Esc</Key> Close
      </span>
    </div>
  );
}

const groupLabel = cn(geist.sectionLabel, 'px-group pt-group pb-bond select-none');
const plural = (n: number) => `${n} ${n === 1 ? 'result' : 'results'}`;

interface Section {
  id: string;
  label: string;
  items: Command[];
  /** The first row's index in `results`, which is also its ⌥ digit less one. */
  start: number;
}

/** Everything the parts render from: the commands, how they bucket, and what the query left. */
interface PaletteView {
  all: Command[];
  byGroup: Map<CommandGroup, Command[]>;
  present: (typeof GROUPS)[number][];
  results: Command[];
  sections: Section[];
}

/**
 * The palette's contract, in the viewer's own state/actions shape. State is signals,
 * so each part re-renders on what it reads: the legend never, the field not on ⌥.
 */
interface PaletteContext {
  state: {
    query: Signal<string>;
    filter: Signal<Filter>;
    /** Held ⌥ swaps each row's hint for the digit that jumps to it. */
    altDown: Signal<boolean>;
    view: ReadonlySignal<PaletteView>;
  };
  actions: {
    run: (args: { cmd: Command | undefined; via: 'select' | 'alt-digit' }) => void;
    cycleFilter: (dir: 1 | -1) => void;
  };
}

const Palette = createContext<PaletteContext | null>(null);

function usePalette(): PaletteContext {
  const ctx = useContext(Palette);
  if (!ctx) throw new Error('usePalette() called outside <PaletteProvider>');
  return ctx;
}

function viewOf({ all, query, filter }: { all: Command[]; query: string; filter: Filter }): PaletteView {
  const byGroup = new Map<CommandGroup, Command[]>();
  for (const c of all) {
    const list = byGroup.get(c.group);
    if (list) list.push(c);
    else byGroup.set(c.group, [c]);
  }
  const present = GROUPS.filter((g) => byGroup.has(g.id));
  const q = query.trim();
  const results = rankItems({ query: q, items: filter === ALL ? all : (byGroup.get(filter) ?? []) });
  // A query ranks across groups, so headings would split the ranking; without one the list reads by group.
  const raw = q
    ? [{ id: 'results', label: plural(results.length), items: results }]
    : present.filter((g) => filter === ALL || g.id === filter).map((g) => ({ ...g, items: byGroup.get(g.id) ?? [] }));
  let start = 0;
  const sections = raw.map((s) => {
    const section = { ...s, start };
    start += s.items.length;
    return section;
  });
  return { all, byGroup, present, results, sections };
}

/** Mounted only while open, so every opening starts with a fresh query and filter. */
function PaletteProvider({ children }: { children: ComponentChildren }) {
  const {
    actions: { scrollToAnnotation },
  } = useViewerFrame();
  const query = useSignal('');
  const filter = useSignal<Filter>(ALL);
  const altDown = useSignal(false);
  // Reads the room's signals but not the query, so typing re-ranks without rebuilding every row.
  const commands = useComputed(() => buildCommands(scrollToAnnotation));
  const view = useComputed(() => viewOf({ all: commands.value, query: query.value, filter: filter.value }));

  const ctx = useMemo<PaletteContext>(
    () => ({
      state: { query, filter, altDown, view },
      actions: {
        run: ({ cmd, via }) => {
          if (!cmd) return;
          showCommandPanel.value = false;
          // Annotation and page ids are room ids, and a room id is its access token.
          // The this-comment rows carry fixed literal ids, so they can be named too.
          const named = cmd.group === 'tools' || cmd.group === 'actions' || cmd.group === 'comment';
          capture('command_run', { group: cmd.group, command: named ? cmd.id : undefined, via });
          cmd.run();
        },
        cycleFilter: (dir) => {
          const order: Filter[] = [ALL, ...view.peek().present.map((g) => g.id)];
          filter.value = order[(order.indexOf(filter.peek()) + dir + order.length) % order.length] ?? ALL;
        },
      },
    }),
    [],
  );
  return <Palette.Provider value={ctx}>{children}</Palette.Provider>;
}

/** Base UI's combobox around the parts: it owns highlight, arrows, Enter and the listbox wiring. */
function PaletteCombobox({ children }: { children: ComponentChildren }) {
  const { state } = usePalette();
  return (
    <Autocomplete.Root
      inline
      open
      mode="none"
      autoHighlight="always"
      items={state.view.value.results}
      itemToStringValue={(c: Command) => c.title}
      value={state.query.value}
      onValueChange={(v: string) => {
        state.query.value = v;
      }}
    >
      {children}
    </Autocomplete.Root>
  );
}

function PaletteField() {
  const { state, actions } = usePalette();
  // Arrows, Enter and Escape belong to Base UI; these are the keys it does not have.
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.isComposing) return;
    state.altDown.value = e.altKey;
    if (e.key === 'Tab') {
      e.preventDefault();
      actions.cycleFilter(e.shiftKey ? -1 : 1);
    } else if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
      // tinykeys ignores keys aimed at an input, so the global toggle never sees this one.
      e.preventDefault();
      showCommandPanel.value = false;
    } else if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
      e.preventDefault();
      actions.run({ cmd: state.view.peek().results[Number(e.code.slice(5)) - 1], via: 'alt-digit' });
    }
  };
  return (
    <div class="flex items-center gap-item h-12 px-panel border-b border-(--ds-gray-alpha-400)">
      <Search size={16} strokeWidth={1.5} class="text-(--ds-gray-900) shrink-0" aria-hidden="true" />
      <Autocomplete.Input
        autoFocus
        spellcheck={false}
        placeholder="Search annotations, tools and actions"
        onKeyDown={onKeyDown}
        onKeyUp={(e: KeyboardEvent) => {
          state.altDown.value = e.altKey;
        }}
        onBlur={() => {
          state.altDown.value = false;
        }}
        className="flex-1 min-w-0 h-full bg-transparent border-none outline-none p-0 text-ui-lg text-(--ds-gray-1000) placeholder:text-(--ds-gray-900)"
      />
      <span class="text-mini text-(--ds-gray-900) select-none max-sm:hidden">⌘K</span>
    </div>
  );
}

function PaletteFilters() {
  const { state } = usePalette();
  const { all, byGroup, present } = state.view.value;
  const f = state.filter.value;
  // One group has nothing to filter between.
  if (present.length < 2) return null;
  return (
    <ToggleGroup
      aria-label="Filter"
      value={[f]}
      onValueChange={(next: unknown[]) => {
        // Pressing the active filter again clears it back to All.
        const [v] = next;
        state.filter.value = isFilter(v) ? v : ALL;
      }}
      className="flex items-center gap-bond px-item py-item border-b border-(--ds-gray-alpha-400) overflow-x-auto"
    >
      {[ALL_CHIP, ...present].map((g) => (
        <Toggle
          key={g.id}
          value={g.id}
          className={cn(
            'inline-flex items-center gap-bond h-7 px-group rounded-md border-none cursor-pointer shrink-0 outline-none',
            'text-meta font-medium transition-[background-color,color] duration-ml-fast',
            'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--ds-focus-color)',
            f === g.id ? geist.ctlOn : geist.ctlIdle,
          )}
        >
          {g.label}
          <span class={cn('tabular-nums font-normal', f === g.id && 'opacity-70')}>
            {g.id === ALL ? all.length : (byGroup.get(g.id)?.length ?? 0)}
          </span>
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

function PaletteResults() {
  const { state, actions } = usePalette();
  const { results, sections } = state.view.value;
  const q = state.query.value.trim();
  const altDown = state.altDown.value;
  return (
    <>
      <Autocomplete.Status className="sr-only">{q ? plural(results.length) : ''}</Autocomplete.Status>
      <Autocomplete.Empty className="m-0 py-module px-section text-center text-ui text-(--ds-gray-900) empty:hidden">
        {q ? `Nothing matches ${q}` : 'Nothing here yet'}
      </Autocomplete.Empty>
      <Autocomplete.List
        aria-label="Results"
        className="max-h-[min(360px,52vh)] overflow-y-auto overscroll-contain px-bond pb-bond empty:hidden"
      >
        {sections.map((s) => (
          <Autocomplete.Group key={s.id} items={s.items}>
            <Autocomplete.GroupLabel className={groupLabel}>{s.label}</Autocomplete.GroupLabel>
            {s.items.map((cmd, j) => {
              const i = s.start + j;
              const hint = altDown && i < QUICK_PICKS ? `⌥${i + 1}` : cmd.hint;
              return (
                <Autocomplete.Item
                  key={cmd.id}
                  value={cmd}
                  index={i}
                  // Enter reaches here too: Base UI commits the highlighted row by clicking it.
                  onClick={() => actions.run({ cmd, via: 'select' })}
                  className="flex items-center gap-group h-9 px-group rounded-lg cursor-pointer select-none outline-none data-highlighted:bg-(--ds-gray-alpha-100) active:bg-(--ds-gray-alpha-200)"
                >
                  <span class="w-4 h-4 grid place-items-center shrink-0 text-(--ds-gray-900)">{cmd.glyph}</span>
                  <span class="flex-1 min-w-0 truncate text-ui text-(--ds-gray-1000) tracking-ui">{cmd.title}</span>
                  {hint && <span class="shrink-0 text-meta text-(--ds-gray-900) tabular-nums">{hint}</span>}
                </Autocomplete.Item>
              );
            })}
          </Autocomplete.Group>
        ))}
      </Autocomplete.List>
    </>
  );
}

/** ⌘K: one field over the room's annotations, the tools, the viewer's actions and a project's other pages. */
export function CommandPanel() {
  return (
    <Dialog.Root
      open={showCommandPanel.value}
      onOpenChange={(next: boolean) => {
        showCommandPanel.value = next;
      }}
    >
      <Dialog.Portal container={portalContainer.value ?? undefined}>
        <Dialog.Backdrop className="fixed inset-0 z-2147483647 bg-black/40 transition-opacity duration-ml-fast ease-out data-starting-style:opacity-0 data-ending-style:opacity-0" />
        <Dialog.Popup
          aria-label="Command menu"
          // The field keeps focus wherever the panel is clicked, so its keys never stop working.
          onMouseDown={(e: MouseEvent) => {
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
          }}
          className={cn(
            geist.surface,
            glass.font,
            'fixed left-1/2 top-[14vh] -translate-x-1/2 z-2147483647 pointer-events-auto',
            'w-[600px] max-w-[calc(100vw-32px)] overflow-hidden flex flex-col outline-none',
            'transition-[opacity,scale] duration-ml-fast ease-ml-spring',
            'data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95',
          )}
        >
          <PaletteProvider>
            <PaletteCombobox>
              <PaletteField />
              <PaletteFilters />
              <PaletteResults />
            </PaletteCombobox>
            <Legend />
          </PaletteProvider>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
