import { prefersReducedMotion } from '@ext/lib/media';
import { activeTool, isDrawingTool } from '@ext/lib/tool-state';
import { CHROME_STORE_URL } from '@marklayer/brand';
import { cn } from '@marklayer/ui/cn';
import { useSignal } from '@preact/signals';
import copy from '@site/data/home-copy.json';
import { ASK_AI, ASK_AI_LABEL, COLOPHON, FOOTER_COLUMNS, TRADEMARK_NOTICE } from '@site/lib/footer';
import { Pause, Play } from 'lucide-preact';
import { lazy, Suspense } from 'preact/compat';
import { useEffect } from 'preact/hooks';
import {
  type SimpleIcon,
  siDiscord,
  siGithub,
  siJira,
  siLinear,
  siNotion,
  siProducthunt,
  siTrello,
  siZapier,
} from 'simple-icons';
import { capture } from './analytics';
import { Band, FRAME_CLS } from './landing/Band';
import { ChannelCycle } from './landing/ChannelCycle';
import { ChromeIcon, ChromeStoreLink } from './landing/ChromeStoreLink';
import { NAV_LINKS } from './landing/content';
import { DemoStage } from './landing/DemoStage';
import { FakeCursors } from './landing/FakeCursors';
import { Faq } from './landing/Faq';
import { HeroSource } from './landing/HeroSource';
import { isMobileDevice, motionPaused } from './landing/landing-state';
import { MarkerStrokes } from './landing/MarkerStrokes';
import { useLandingCanvas } from './landing/useLandingCanvas';
import { useLandingSelection } from './landing/useLandingSelection';
import { useLandingShortcuts } from './landing/useLandingShortcuts';
import { GithubLink, ICON_LINK_CLS, Logo } from './shared';
import { STATUS_LABEL, systemStatus } from './status';

const layers = () => import('./landing/LandingLayers');
const LandingMarks = lazy(() => layers().then((m) => m.LandingMarks));
const LandingChrome = lazy(() => layers().then((m) => m.LandingChrome));

/** Where a comment can be filed. Slack is named without its mark: its brand policy bars third-party use. */
const DESTINATIONS: { label: string; icon?: SimpleIcon }[] = [
  { label: 'Linear', icon: siLinear },
  { label: 'GitHub', icon: siGithub },
  { label: 'Jira', icon: siJira },
  { label: 'Notion', icon: siNotion },
  { label: 'Slack' },
  { label: 'Trello', icon: siTrello },
  { label: 'Discord', icon: siDiscord },
  { label: 'Zapier', icon: siZapier },
];

/**
 * True until the page first scrolls, so the nav draws its rule only once
 * something passes under it. An observer on a sentinel at the hero's top, not
 * a scroll listener.
 */
function useAtTop() {
  const over = useSignal(true);
  useEffect(() => {
    const el = document.getElementById('lp-hero-top');
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry) over.value = entry.isIntersecting;
    });
    io.observe(el);
    return () => io.disconnect();
  }, [over]);
  return over;
}

/** Stops the headline, the demo cursors and the review in the window, for anyone they distract. */
function MotionToggle() {
  if (prefersReducedMotion()) return null;
  const paused = motionPaused.value;
  const label = paused ? 'Play animations' : 'Pause animations';
  const Glyph = paused ? Play : Pause;
  return (
    <button
      type="button"
      title={label}
      class={cn(ICON_LINK_CLS, 'cursor-pointer border-none bg-transparent text-ml-fg/70 hover:text-ml-fg')}
      onClick={() => {
        motionPaused.value = !paused;
      }}
    >
      <span class="sr-only">{label}</span>
      <Glyph size={16} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

/**
 * The marketing page, which is also a live board: every mark on the first screen
 * is a real op on the real op stream, drawn with the product's own canvas and
 * toolbar.
 *
 * The behaviour that makes that true lives in `./landing` — the drawing engine,
 * the keyboard layer, the seeded pin, uploads and presence each as one hook — so
 * what is left here is the composition.
 */
export function Landing() {
  const { canvasRef, onDown } = useLandingCanvas();
  useLandingShortcuts();
  useLandingSelection();
  const atTop = useAtTop();

  const tool = activeTool.value;
  const showCanvas = isDrawingTool(tool) && tool !== 'comment' && tool !== 'text' && tool !== 'selection';

  return (
    <>
      {/* The board. Every mark on the first screen is real: the canvas, the
          toolbar and the strokes are the product's own, on its real op stream. */}
      <div
        class="ml-force-light lp-voice relative min-h-screen overflow-x-clip lp-board"
        data-still={motionPaused.value ? '' : undefined}
      >
        <a
          href="#content"
          class="sr-only focus:not-sr-only focus:fixed focus:top-item focus:left-section focus:z-2147483647 focus:rounded-full focus:bg-ml-btn focus:px-panel focus:py-item focus:font-medium focus:text-ml-btn-fg focus:text-ui-lg focus:no-underline"
        >
          Skip to content
        </a>
        {/* On the rails: the wordmark starts on the left one and the install button ends on the right. */}
        <header
          class="lp-nav sticky top-0 z-2147483647 px-section lg:px-stage"
          data-at-top={atTop.value ? 'true' : undefined}
        >
          <nav
            class={cn(FRAME_CLS, 'grid h-14 grid-cols-[1fr_auto] items-center gap-section lg:grid-cols-[1fr_auto_1fr]')}
          >
            <a href="/" class="flex items-center gap-bond justify-self-start no-underline">
              <Logo size={26} />
              <span class="text-lede font-semibold tracking-brand text-ml-fg">MarkLayer</span>
            </a>
            {/* From `lg`: a tablet has no room for them beside the buttons. */}
            <div class="hidden items-center gap-item lg:flex">
              {NAV_LINKS.map(({ label, href }) => (
                <a
                  key={href}
                  href={href}
                  class="whitespace-nowrap px-group py-item text-ui-lg font-medium text-ml-fg no-underline transition-colors hover:text-ml-fg/65"
                >
                  {label}
                </a>
              ))}
            </div>
            <div class="flex items-center gap-bond justify-self-end">
              <MotionToggle />
              <a
                href="https://www.producthunt.com/posts/marklayer"
                target="_blank"
                rel="noopener"
                class={cn(ICON_LINK_CLS, 'text-ml-fg/70 hover:text-ml-fg')}
              >
                <span class="sr-only">Product Hunt</span>
                <svg class="size-[18px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d={siProducthunt.path} />
                </svg>
              </a>
              <GithubLink dark />
              {!isMobileDevice() && (
                <a
                  href={CHROME_STORE_URL}
                  target="_blank"
                  rel="noopener"
                  class="lp-cta ml-item hidden h-9 items-center whitespace-nowrap rounded-full px-panel text-ui-lg font-medium text-white no-underline transition-colors sm:inline-flex"
                  onClick={() => capture('extension_install_clicked', { at: 'nav' })}
                >
                  Add to Chrome
                </a>
              )}
            </div>
          </nav>
        </header>

        <main id="content">
          {/* The hero starts at the page's top edge, under the nav. */}
          <section class="lp-hero relative isolate">
            <div id="lp-hero-top" class="pointer-events-none absolute inset-x-0 top-0 h-item" aria-hidden="true" />
            <div class="relative flex flex-col items-center px-section pt-module pb-module text-center sm:pt-band">
              {/* The demo cursors belong to the copy and scroll away with it. */}
              <FakeCursors />

              {/* Two explicit lines, no `text-balance`: only line two holds the
                  cycling word, so the block's height never changes as it swaps. */}
              <h1 class="lp-display lp-fade-up text-hero text-ml-fg" style={{ animationDelay: '0.05s' }}>
                <span class="block">{copy.headlinePrefix}</span>
                <span class="block">
                  {copy.headlineJoiner} <ChannelCycle /> {copy.headlineSuffix}
                </span>
              </h1>

              <p
                class="lp-fade-up mt-panel max-w-[56ch] text-lede leading-prose text-balance text-ml-fg/80"
                style={{ animationDelay: '0.1s' }}
              >
                Send one link. Your client comments on the live page, with nothing to install and no account.
              </p>

              {/* Pasting a URL delivers the product in one step; the install
                  is the higher-friction ask, so it sits in the nav. */}
              <HeroSource />
            </div>

            <div class="px-section pb-module lg:px-band lg:pb-band">
              <div class="mx-auto w-full max-w-[80rem]">
                <DemoStage />
              </div>
            </div>
          </section>

          <Band class="text-center">
            <h2 class="text-lede font-medium text-balance text-ml-fg/65">
              Send any comment on to where the work happens
            </h2>
            <ul class="mx-auto mt-region grid max-w-[50rem] list-none grid-cols-2 gap-y-region p-0 sm:grid-cols-4">
              {DESTINATIONS.map(({ label, icon }) => (
                <li
                  key={label}
                  class="m-0 inline-flex items-center justify-center gap-item p-0 text-intro font-semibold tracking-display text-ml-fg/70"
                >
                  {icon && (
                    <svg class="size-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d={icon.path} />
                    </svg>
                  )}
                  {label}
                </li>
              ))}
            </ul>
          </Band>

          <Band>
            <div class="grid gap-region md:grid-cols-[1.1fr_2fr] md:gap-band">
              <h2 class="lp-display text-statement text-balance text-ml-fg md:sticky md:top-stage md:self-start">
                Questions, answered.
              </h2>
              <Faq />
            </div>
          </Band>

          {/* The close: the opening strokes again, held inside the rails. */}
          <Band bare>
            <div class="px-section pt-band text-center lg:pt-stage">
              <h2 class="lp-display mx-auto mb-region max-w-[14em] text-statement text-balance text-ml-fg">
                Get feedback on the page, not in your inbox.
              </h2>
              <ChromeStoreLink label="Add to Chrome" at="closing" />
            </div>
            <MarkerStrokes class="mt-module block h-48 w-full lg:h-64" />
          </Band>
        </main>

        {/* The same content the marketing pages close with (SiteFooter.astro), read from `@site/lib/footer`. */}
        <footer class="lp-band relative lg:px-stage">
          <div class={cn(FRAME_CLS, 'lp-crossing relative px-section pt-band pb-region lg:px-0 lg:pt-stage')}>
            {/* A grid, not `flex-wrap`: wrapping drops the fourth column onto
                its own row as soon as the links grow, leaving three columns
                and an orphan off the shared baseline. */}
            <div class="grid grid-cols-2 gap-x-region gap-y-region text-ui-lg sm:grid-cols-4">
              {FOOTER_COLUMNS.map((col) => (
                <div key={col.heading}>
                  <p class="m-0 mb-item text-ui-lg font-medium text-ml-fg/60">{col.heading}</p>
                  <ul class="m-0 list-none p-0">
                    {col.links.map((l) => (
                      <li key={l.href} class="m-0 p-0">
                        <a
                          href={l.href}
                          target={l.external ? '_blank' : undefined}
                          rel={l.external ? 'noopener noreferrer' : undefined}
                          class="inline-flex min-h-8 items-center font-medium text-ml-fg no-underline transition-colors duration-ml-fast pointer-coarse:min-h-11 hover:text-ml-fg/65"
                        >
                          {l.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div class="mt-band flex flex-wrap items-center justify-between gap-x-region gap-y-group border-ml-rule border-t pt-section">
              <p class="m-0 text-ui text-ml-fg/65">
                &copy; {new Date().getFullYear()} MarkLayer &middot; {COLOPHON}
              </p>
              <div class="flex flex-wrap items-center gap-x-section gap-y-item">
                {/* Starts at `ok`, which is what the page attests — it came
                    from the Worker that answers `/api/health` — and downgrades
                    only on a probe that measured D1 or R2 not answering. */}
                <p class="ml-live" data-ml-status={systemStatus.value} role="status">
                  <span class="ml-live-dot" aria-hidden="true" />
                  {STATUS_LABEL[systemStatus.value]}
                </p>
                <ul class="-mr-item m-0 flex list-none items-center p-0" aria-label={ASK_AI_LABEL}>
                  {ASK_AI.map((a) => (
                    <li key={a.label} class="m-0 p-0">
                      <a
                        href={a.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Ask ${a.label} about MarkLayer`}
                        class="inline-flex items-center justify-center rounded-md p-item text-ml-fg/60 no-underline transition-colors duration-ml-fast pointer-coarse:size-11 pointer-coarse:p-0 hover:text-ml-fg"
                      >
                        {/* An sr-only label rather than `aria-label`: it survives translation. */}
                        <span class="sr-only">Ask {a.label} about MarkLayer</span>
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          fill-rule="evenodd"
                          aria-hidden="true"
                        >
                          <path d={a.path} />
                        </svg>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {/* The page's own toolbar docks over the last strip of the screen, so the fine print clears it. */}
            <p class="mt-section mb-band max-w-[49ch] text-fine text-pretty text-ml-fg/65">{TRADEMARK_NOTICE}</p>
          </div>
        </footer>

        <Suspense fallback={null}>
          <LandingMarks />
        </Suspense>

        <canvas
          ref={canvasRef}
          onPointerDown={onDown}
          class="absolute inset-x-0 top-0 z-2147483645"
          style={{
            height: '100%',
            touchAction: 'none',
            pointerEvents: showCanvas ? 'auto' : 'none',
            cursor: showCanvas ? 'crosshair' : 'default',
          }}
        />

        <Suspense fallback={null}>
          <LandingChrome />
        </Suspense>
      </div>
    </>
  );
}
