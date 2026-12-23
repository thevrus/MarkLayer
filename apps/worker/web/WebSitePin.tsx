import { MentionText } from '@ext/components/MentionText';
import { ThreadHeader, threadCard } from '@ext/components/ThreadCard';
import { geist } from '@ext/lib/geist';
import { glass } from '@ext/lib/glass';
import { isAgentAuthored } from '@marklayer/types/agents';
import { cn } from '@marklayer/ui/cn';
import { computed } from '@preact/signals';
import { Globe } from 'lucide-preact';
import { pointAt, siteJobId } from './anchor-jobs';
import { cardFlip } from './iframeOverlay';
import type { SiteComment } from './pageMatch';
import { projectPages, siteComments, switchPage } from './projects';
import { PlacedMarks } from './ScrollPlane';
import { viewerLink } from './viewer/viewerLink';
import { openAnnotation } from './viewer-actions';
import { compactChrome, cssScale, hoverless, opMatchesDevice } from './viewer-state';

const deviceSiteComments = computed(() => siteComments.value.filter((m) => opMatchesDevice(m.op)));

const pathOf = (url: string | null | undefined): string => {
  if (!url) return 'another page';
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

/** The thread lives in its own page's room, so acting on it means going there. */
function openThread({ op, pageIdx }: SiteComment) {
  switchPage(pageIdx);
  openAnnotation(op.id);
}

/**
 * A site-wide comment from another page of the project, shown here because this page has the
 * element too. Read-only: the room that owns the thread is the only one that can write to it.
 */
function WebSitePin({ mirror, scrollY }: { mirror: SiteComment; scrollY: number }) {
  const { op, pageIdx, replies } = mirror;
  const { x, y, strategy } = pointAt({ resolved: viewerLink.resolved.value, id: siteJobId(op.id), at: op });
  // No element, no pin: the stored point belongs to another page's layout. Unanswered counts as none.
  if (strategy === null) return null;
  const left = x;
  const top = y - scrollY;
  const { flipH, flipV } = cardFlip({ x: left, y: top, reach: { x: 320, y: 240 } });
  const from = pathOf(projectPages.value[pageIdx]?.url);

  return (
    <div
      class={cn('absolute pointer-events-auto cursor-pointer hover:z-50 group/pin', glass.font)}
      style={{ left, top }}
      data-marker
      onClick={(e) => {
        // The overlay under the pin places a new comment on a click.
        e.stopPropagation();
        if (hoverless.value) openThread(mirror);
      }}
    >
      <div class="relative -translate-x-1/2 -translate-y-1/2">
        <div
          role="img"
          aria-label={`Site-wide comment from ${from}`}
          class="relative w-7 h-7 rounded-full text-white grid place-items-center pointer-coarse:after:absolute pointer-coarse:after:-inset-2
                 shadow-[0_0_0_2px_var(--ds-background-100),0_1px_2px_oklch(0_0_0/0.25)]
                 transition-[box-shadow] duration-ml-fast ease-out
                 group-hover/pin:shadow-[0_0_0_3px_var(--ds-background-100),0_1px_2px_oklch(0_0_0/0.3)]"
          style={{ background: op.color, scale: compactChrome.value ? String(1 / cssScale.value) : undefined }}
        >
          {/* A globe, not the number: that number counts comments on the page it came from. */}
          <Globe size={14} strokeWidth={2} aria-hidden="true" />
        </div>

        {!hoverless.value && (
          <div
            class={cn(
              'absolute',
              flipV ? 'bottom-0' : 'top-0',
              flipH ? 'right-full pr-item' : 'left-full pl-item',
              'pointer-events-none group-hover/pin:pointer-events-auto',
            )}
          >
            <div
              class={cn(
                threadCard,
                'w-[300px] max-h-[400px] overflow-y-auto opacity-0',
                flipH ? 'translate-x-[6px]' : 'translate-x-[-6px]',
                'transition-[opacity,translate] duration-ml-fast ease-out',
                'group-hover/pin:opacity-100 group-hover/pin:translate-x-0',
              )}
            >
              <ThreadHeader
                uid={op.authorId}
                agent={isAgentAuthored(op) ? op.author : undefined}
                color={op.color}
                author={op.author}
                ts={op.ts}
                priority={op.priority}
              />
              <div class={cn(geist.divider, 'mx-panel')} />
              <p class="px-panel py-group m-0 text-(--ds-gray-1000) text-ui leading-body wrap-break-word whitespace-pre-wrap">
                <MentionText text={op.text} mentions={op.mentions} />
              </p>
              <div class={cn(geist.divider, 'mx-panel')} />
              <div class="flex items-center justify-between gap-group px-panel py-group">
                <span class="min-w-0 truncate text-meta text-(--ds-gray-900)" title={from}>
                  Site-wide, from {from}
                </span>
                <button
                  type="button"
                  onClick={() => openThread(mirror)}
                  class={cn(geist.bareBtn, 'shrink-0 font-medium text-(--ds-gray-1000) underline underline-offset-2')}
                >
                  {replies > 0 ? `Open thread (${replies})` : 'Open thread'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Every site-wide comment the project's other pages left for the one on screen. */
export function WebSitePins() {
  return (
    <PlacedMarks
      items={deviceSiteComments.value}
      jobId={(mirror) => siteJobId(mirror.op.id)}
      render={(mirror, scrollY) => <WebSitePin mirror={mirror} scrollY={scrollY} />}
    />
  );
}
