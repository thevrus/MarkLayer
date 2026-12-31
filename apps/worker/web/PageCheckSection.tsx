import { PanelSection } from '@ext/components/PanelSection';
import { secondaryBtn } from '@ext/lib/buttons';
import { geist } from '@ext/lib/geist';
import { cn } from '@marklayer/ui/cn';
import { Check, MapPin, ScanSearch } from 'lucide-preact';
import type { PageFinding } from '../shared/frame-protocol';
import { ScrollPlane } from './ScrollPlane';
import { infoPanelOpen } from './ui-state';
import {
  checkSectionOpen,
  findingLabel,
  findingText,
  pageCheck,
  pinFinding,
  pinOf,
  RULE_LABELS,
  RULES,
  runPageCheck,
  showFinding,
  shownFinding,
} from './viewer/pageCheck';
import { openAnnotation } from './viewer-actions';
import { iframeScrollY, isReadonly } from './viewer-state';
import { useViewerFrame } from './viewerFrame';

const note = 'm-0 text-meta text-(--ds-gray-900) leading-snug';

function FindingRow({ finding }: { finding: PageFinding }) {
  const {
    actions: { scrollToAnnotation },
  } = useViewerFrame();
  const shown = shownFinding.value?.finding === finding;
  const pin = pinOf(finding);
  const label = findingLabel(finding);
  return (
    <li class={cn('rounded-md', shown && 'bg-(--ds-gray-alpha-100)')}>
      <div class="flex items-center gap-bond">
        <button
          type="button"
          aria-expanded={shown}
          onClick={() => void showFinding({ finding, scrollTo: scrollToAnnotation })}
          class="flex h-8 flex-1 min-w-0 items-center gap-item px-item rounded-md bg-transparent border-none cursor-pointer text-left text-ui text-(--ds-gray-1000) outline-none
                 hover:bg-(--ds-gray-alpha-100) transition-colors duration-ml-fast
                 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ds-focus-color)"
        >
          <span class="flex-1 truncate">{label}</span>
          {finding.issue.rule === 'contrast' && (
            <span class="shrink-0 text-meta tabular-nums text-(--ds-gray-900)">{finding.issue.ratio}:1</span>
          )}
        </button>
        {pin ? (
          <button
            type="button"
            title="Open the comment"
            aria-label={`Pinned as comment ${pin.num}. Open it`}
            onClick={() => openAnnotation(pin.id)}
            class={cn(geist.ctl, geist.ctlIdle)}
          >
            <Check size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : (
          !isReadonly.value && (
            <button
              type="button"
              title="Pin as a comment"
              aria-label={`Pin as a comment: ${label}`}
              onClick={() => pinFinding(finding)}
              class={cn(geist.ctl, geist.ctlIdle)}
            >
              <MapPin size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )
        )}
      </div>
      {shown && <p class={cn(note, 'px-item pb-item')}>{findingText(finding)}</p>}
    </li>
  );
}

function Results() {
  const state = pageCheck.value;
  if (state.phase === 'failed') {
    return <p class={note}>Could not check this page. Wait for it to finish loading, then try again.</p>;
  }
  if (state.phase !== 'done') return null;
  const { findings, total, partial } = state;
  return (
    <>
      {RULES.map((rule) => {
        const rows = findings.filter((f) => f.issue.rule === rule);
        if (rows.length === 0) return null;
        return (
          <section key={rule} aria-label={RULE_LABELS[rule]}>
            <h3 class={cn(geist.sectionLabel, 'm-0 px-item')}>
              {RULE_LABELS[rule]} <span class="tabular-nums">({rows.length})</span>
            </h3>
            <ul class="m-0 p-0 list-none">
              {rows.map((finding) => (
                <FindingRow key={`${finding.target.selector} ${finding.x} ${finding.y}`} finding={finding} />
              ))}
            </ul>
          </section>
        );
      })}
      {total > findings.length && <p class={note}>{total - findings.length} more of the same kinds not listed.</p>}
      {partial && <p class={note}>This page is very long, so contrast was only checked part of the way down.</p>}
    </>
  );
}

/** What a screen reader hears when a check ends; the rows themselves are too much to read out. */
function summary(): string {
  const state = pageCheck.value;
  if (state.phase === 'running') return 'Checking…';
  if (state.phase === 'blank')
    return 'Could not check this page: there is no text or image on it to read. It may not have loaded properly here.';
  if (state.phase !== 'done') return '';
  if (state.total === 0) return 'Nothing found. Text over photos and gradients still needs your eye.';
  return `${state.total} ${state.total === 1 ? 'thing' : 'things'} to look at. Only you see this list until you pin one.`;
}

export function PageCheckSection() {
  const { phase } = pageCheck.value;
  const text = summary();
  return (
    <PanelSection
      icon={ScanSearch}
      label="Check this page"
      open={checkSectionOpen.value}
      onOpenChange={(open) => {
        checkSectionOpen.value = open;
        if (!open) shownFinding.value = null;
      }}
    >
      <div class="flex flex-col gap-item">
        {phase === 'idle' && (
          <p class={note}>
            Finds broken images, missing alt text, low contrast and skipped headings. Only you see the list until you
            pin something.
          </p>
        )}
        <button
          type="button"
          class={cn(secondaryBtn, 'self-start')}
          aria-disabled={phase === 'running'}
          onClick={() => {
            if (phase !== 'running') void runPageCheck();
          }}
        >
          {phase === 'idle' || phase === 'running' ? 'Check page' : 'Check again'}
        </button>
        <p class={cn(note, !text && 'sr-only')} role="status">
          {text}
        </p>
        <Results />
      </div>
    </PanelSection>
  );
}

/** The box around the finding last opened, on the page itself. */
export function FindingHighlight() {
  const shown = shownFinding.value;
  // With the list put away there is nothing left to say what the box is about.
  if (!shown || !infoPanelOpen.value) return null;
  const { x, y, width, height } = shown.box;
  return (
    <div class="absolute inset-0 pointer-events-none overflow-clip">
      <ScrollPlane>
        <div
          class="absolute rounded-sm outline-solid outline-2 outline-offset-4 outline-(--ds-focus-color) animate-ml-fade-in"
          style={{ left: x, top: y - iframeScrollY.value, width, height }}
        />
      </ScrollPlane>
    </div>
  );
}
