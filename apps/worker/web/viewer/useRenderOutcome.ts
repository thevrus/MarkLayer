import { pageErrors } from '@ext/lib/page-errors';
import { elementToolsUnavailable } from '@ext/lib/tool-state';
import { type Signal, signal, useSignalEffect } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { FRAME_MESSAGE, type FrameMessage, onFrameMessage, proxyFrameOrigin } from '../../shared/frame-protocol';
import type { ProxyErrorLabel } from '../../shared/proxy-errors';
import { capture } from '../analytics';
import { pageUrl } from '../projects';
import type { RenderFailure } from '../viewerFrame';

type AgentState = Extract<FrameMessage, { type: typeof FRAME_MESSAGE.agentState }>;

interface RenderSignals {
  iframeLoaded: Signal<boolean>;
  renderFailed: Signal<RenderFailure | null>;
  pageSlow: Signal<boolean>;
}

/**
 * When to stop reassuring and start warning, and when to give up entirely.
 *
 * These used to be one 12s timer that did both, which made `timeout` the largest
 * failure bucket in the product while the proxy was answering 92% of fetches with
 * clean HTML at a 200ms median. Slow is not broken: the mark only changes the
 * copy, and the bound sits far enough out that a genuinely slow host still gets
 * to render.
 */
const SLOW_AFTER_MS = 12_000;
const GIVE_UP_AFTER_MS = 30_000;

/**
 * The host of the page being annotated, or `''` when there isn't one to name.
 *
 * Reported on every render outcome, success included, because without it a
 * failure rate is a number nobody can act on: "a fifth of renders fail" gives you
 * nothing to fix, while "these nine hosts fail and these four hundred don't" is a
 * work queue. Host only, never the path or query — the server side already
 * reports exactly this much for a site that refuses the proxy (`blockedDomain`),
 * and a bare hostname carries none of the private detail a full URL does. The
 * room id still never leaves.
 */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * The render-state machine behind `useRenderOutcome`, without the hook, so it can be driven
 * message by message. Everything it knows about the page comes from the frame agent.
 */
export function createRenderOutcome({ iframeLoaded, renderFailed, pageSlow }: RenderSignals) {
  let renderStart = 0;
  /** One outcome per page, first report wins — see `settleSuccess`. */
  let reported = false;
  /** `ml-ready` has arrived, so any refusal from this page has too. */
  let ready = false;
  /** When the page came on screen, held until `ml-ready` can vouch for it. */
  let revealedAt: number | null = null;
  /** The agent's latest report on the page now loading or shown; null until it has spoken. */
  let agent: AgentState | null = null;
  /**
   * Documents a `load` has already been settled for. A cross-origin frame's messages are not
   * ordered against its `load`, so a late word from the page just left must not vouch for the next.
   */
  const settledDocs = new Set<string>();
  /** What the proxy said went wrong, when it answered the frame with one of its own errors. */
  let proxyErrorLabel: ProxyErrorLabel | null = null;
  /** Bumped on reset, so a `load` decision still pending from the previous page is dropped. */
  let generation = 0;
  /**
   * Bumped on every retry. A timeout leaves `iframeLoaded` false, so writing false again
   * cannot re-run the watch effect — this is what re-arms the slow/give-up timers.
   */
  const loadAttempt = signal(0);

  /** The page the state below belongs to. */
  let currentUrl: string | null = null;

  const reset = () => {
    iframeLoaded.value = false;
    renderFailed.value = null;
    pageSlow.value = false;
    reported = false;
    ready = false;
    revealedAt = null;
    agent = null;
    proxyErrorLabel = null;
    generation++;
  };

  /** Sets the failure and reports it together, so neither a silent screen nor an unseen event can happen. */
  const failRender = (reason: RenderFailure, extra?: Record<string, unknown>) => {
    renderFailed.value = reason;
    if (reported) return;
    reported = true;
    capture('page_render_failed', {
      // Still no full `url` and no `annotation_id`: the annotated page can be
      // private and the room ID is an unlisted share credential. The host is the
      // one part that has to be here — see `hostOf`.
      reason,
      host: hostOf(pageUrl.peek()),
      duration_ms: Math.round(performance.now() - renderStart),
      ...extra,
    });
  };

  const settleSuccess = () => {
    if (revealedAt === null || !ready || reported || renderFailed.peek()) return;
    reported = true;
    capture('page_rendered', { host: hostOf(pageUrl.peek()), duration_ms: Math.round(revealedAt - renderStart) });
  };

  /**
   * The success half, and why it waits: a firewall challenge is served with the
   * proxy's scripts in it, so the page looks like a clean render until its own
   * `ml-blocked` arrives. The proxy posts `ml-ready` after that notice, so hearing
   * it means there was none. Without the wait every blocked page would also count
   * as a success, which is the number this event exists to be the denominator of.
   */
  const frameReady = () => {
    ready = true;
    settleSuccess();
  };

  /** Show the frame. A firewall notice can land before `load` and has to survive it; a missed agent or timer need not. */
  const reveal = (event?: string) => {
    const failed = renderFailed.peek();
    if (failed === 'timeout' || failed === 'no-marker') renderFailed.value = null;
    iframeLoaded.value = true;
    if (event) capture(event, { host: hostOf(pageUrl.peek()) });
    revealedAt ??= performance.now();
    settleSuccess();
  };

  /**
   * Why the agent and not `load`: the iframe's load event waits for every
   * sub-resource, so a single hung font or tracking pixel routed through /px/
   * keeps it from ever firing on a page that is already fully painted. That is
   * the actual shape of most "render failures" here. The agent speaks during
   * parse, but that alone only proves the response arrived — revealing there
   * shows a blank white box. `readyState` leaving 'loading' is DOMContentLoaded:
   * the page is genuinely on screen, without waiting on sub-resources.
   */
  /**
   * Resets once per page, from whichever comes first: the effect watching `pageUrl`, or the
   * frame itself, since a small error page can finish loading before that effect has run.
   */
  const syncUrl = () => {
    const url = pageUrl.peek();
    if (url === currentUrl) return;
    currentUrl = url;
    reset();
  };

  const agentState = (state: AgentState) => {
    syncUrl();
    const settled = settledDocs.has(state.doc);
    // The page on screen keeps talking; one already settled while another loads is the old page.
    if (settled && !iframeLoaded.peek()) return;
    agent = state;
    // The tools and device sizes that act on an element tree come off for a document.
    elementToolsUnavailable.value = state.isDocument;
    if (state.isDocument) pageErrors.value = [];
    if (!pageUrl.peek() || state.readyState === 'loading') return;
    // An empty body is nothing to reveal: the agent re-reports once the body fills,
    // and until then the give-up timer stays the bound on the wait.
    if (!state.hasBody) return;
    // A page whose agent was only heard after its `load` was ruled a failure is shown after all.
    if (!iframeLoaded.peek()) reveal();
    else if (!settled && renderFailed.peek() === 'no-marker') {
      settledDocs.add(state.doc);
      reveal();
    }
  };

  const proxyError = (label: ProxyErrorLabel) => {
    syncUrl();
    proxyErrorLabel = label;
  };

  /** The frame's `load`: an agent that never spoke means an error response was served, or the frame left the proxy. */
  const frameLoaded = () => {
    syncUrl();
    if (!pageUrl.peek()) {
      iframeLoaded.value = true;
      return;
    }
    // The agent posts during parse, long before `load`, but messages and `load` are separate
    // task sources, so one more turn lets anything already queued land first.
    const at = generation;
    setTimeout(() => {
      if (at !== generation) return;
      const doc = agent?.doc;
      if (doc !== undefined && agent?.hasBody && !settledDocs.has(doc)) {
        settledDocs.add(doc);
        reveal();
        return;
      }
      iframeLoaded.value = true;
      // `unreported`: no agent and no error page from the proxy, so a blank body or a frame that
      // left the proxy, which only the frame's own document could tell apart.
      failRender('no-marker', { proxy_error: proxyErrorLabel ?? 'unreported' });
    }, 0);
  };

  const frameErrored = () => failRender('iframe-error');

  /**
   * Back to the loader while the frame refetches the same page; the old page's word no longer counts.
   * The failure clears with it: a retry that goes on to render must not stay under the
   * failure screen, and `reveal` only lifts the soft causes (`timeout`, `no-marker`) itself.
   * `reported` deliberately survives — one outcome per page, first report wins.
   */
  const markLoading = () => {
    iframeLoaded.value = false;
    renderFailed.value = null;
    pageSlow.value = false;
    agent = null;
    proxyErrorLabel = null;
    generation++;
    loadAttempt.value++;
  };

  /** The two timers for a page still loading. Returns their teardown. */
  const watch = () => {
    renderStart = performance.now();
    const slow = setTimeout(() => {
      // Last resort before the loader starts lying: if the page is painted, show
      // it, whatever `readyState` claims. A parser-blocking script routed through
      // /px/ that never resolves pins `readyState` at 'loading' for the life of the
      // tab, so the DOMContentLoaded gate above never opens on a page the user
      // could have been annotating for twelve seconds.
      if (agent?.hasBody) {
        reveal('page_render_revealed_while_loading');
        return;
      }
      pageSlow.value = true;
      capture('page_render_slow', { host: hostOf(pageUrl.peek()) });
    }, SLOW_AFTER_MS);
    // An agent heard after this still reveals the page rather than stranding the
    // failure screen over it, which is what the old single timer did.
    const giveUp = setTimeout(() => failRender('timeout'), GIVE_UP_AFTER_MS);
    return () => {
      clearTimeout(slow);
      clearTimeout(giveUp);
    };
  };

  return {
    loadAttempt,
    syncUrl,
    watch,
    agentState,
    proxyError,
    failRender,
    frameLoaded,
    frameErrored,
    frameReady,
    markLoading,
  };
}

/**
 * Decide, and report, whether the proxied page actually rendered.
 *
 * The one owner of the frame's render state: the reveal, the failure screen, the two
 * timers and the telemetry are a single argument about what "rendered" means, so
 * nothing outside this hook writes `iframeLoaded` or `renderFailed`.
 */
export function useRenderOutcome({
  frameRef,
  ...signals
}: RenderSignals & { frameRef: { current: HTMLIFrameElement | null } }) {
  const outcome = useMemo(() => createRenderOutcome(signals), []);

  // Reset loading state when the proxied URL changes
  useSignalEffect(() => {
    pageUrl.value;
    outcome.syncUrl();
  });

  useSignalEffect(() => {
    // Read first so a retry re-runs this even when `iframeLoaded` never left false.
    outcome.loadAttempt.value;
    if (!pageUrl.value || signals.iframeLoaded.value) return;
    return outcome.watch();
  });

  useSignalEffect(() =>
    onFrameMessage({
      frames: () => [frameRef.current],
      origin: proxyFrameOrigin(),
      handler: ({ message }) => {
        if (message.type === FRAME_MESSAGE.agentState) outcome.agentState(message);
        else if (message.type === FRAME_MESSAGE.proxyError) outcome.proxyError(message.label);
      },
    }),
  );

  const { failRender, frameLoaded, frameErrored, frameReady, markLoading } = outcome;
  return { failRender, frameLoaded, frameErrored, frameReady, markLoading };
}
