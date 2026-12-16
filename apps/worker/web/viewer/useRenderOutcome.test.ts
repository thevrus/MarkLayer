import { describe, expect, jest, mock, test } from 'bun:test';
import { effect, signal } from '@preact/signals';
import { FRAME_MESSAGE } from '../../shared/frame-protocol';
import { pageUrl } from '../projects';
import type { RenderFailure } from '../viewerFrame';

const captured: Array<{ event: string; props?: Record<string, unknown> }> = [];
// Spread, so any other file in the same run that imports analytics still finds all of it.
const analytics = await import('../analytics');
mock.module('../analytics', () => ({
  ...analytics,
  capture: (event: string, props?: Record<string, unknown>) => captured.push({ event, props }),
}));
const { createRenderOutcome } = await import('./useRenderOutcome');

pageUrl.value = 'https://example.com/';
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

function outcome() {
  const iframeLoaded = signal(false);
  const renderFailed = signal<RenderFailure | null>(null);
  const machine = createRenderOutcome({ iframeLoaded, renderFailed, pageSlow: signal(false) });
  const say = ({
    doc = 'a',
    readyState,
    hasBody = true,
  }: {
    doc?: string;
    readyState: 'loading' | 'interactive' | 'complete';
    hasBody?: boolean;
  }) => machine.agentState({ type: FRAME_MESSAGE.agentState, doc, readyState, hasBody, isDocument: false });
  const loaded = async () => {
    machine.frameLoaded();
    await turn();
  };
  return { iframeLoaded, renderFailed, machine, say, loaded };
}

describe('render outcome', () => {
  test('the page shows once its agent says the DOM is parsed, before load', () => {
    const { iframeLoaded, say } = outcome();
    say({ readyState: 'loading' });
    expect(iframeLoaded.value).toBe(false);
    say({ readyState: 'interactive' });
    expect(iframeLoaded.value).toBe(true);
  });

  // Empty body: revealing it showed a blank canvas with no failure and stopped the give-up timer.
  test('an agent reporting an empty body does not reveal the page', () => {
    const { iframeLoaded, say } = outcome();
    say({ readyState: 'interactive', hasBody: false });
    expect(iframeLoaded.value).toBe(false);
    say({ readyState: 'interactive', hasBody: true });
    expect(iframeLoaded.value).toBe(true);
  });

  test('a load whose agent only ever reported an empty body is a failed render, not a blank page', async () => {
    const { iframeLoaded, renderFailed, say, loaded } = outcome();
    say({ readyState: 'complete', hasBody: false });
    await loaded();
    expect(iframeLoaded.value).toBe(true);
    expect(renderFailed.value).toBe('no-marker');
  });

  test('a load with no agent heard is a failed render, named by the proxy when it said why', async () => {
    const { renderFailed, machine, loaded } = outcome();
    captured.length = 0;
    machine.proxyError('fetch-threw');
    await loaded();
    expect(renderFailed.value).toBe('no-marker');
    expect(captured.find(({ event }) => event === 'page_render_failed')?.props?.proxy_error).toBe('fetch-threw');
  });

  test("an agent heard before load vouches for that load only, not the next document's", async () => {
    const { renderFailed, say, loaded } = outcome();
    say({ readyState: 'loading' });
    await loaded();
    expect(renderFailed.value).toBe(null);
    await loaded();
    expect(renderFailed.value).toBe('no-marker');
  });

  test('a late word from the document that already loaded does not vouch for the next one', async () => {
    const { renderFailed, say, loaded } = outcome();
    say({ doc: 'a', readyState: 'complete' });
    await loaded();
    say({ doc: 'a', readyState: 'complete' });
    await loaded();
    expect(renderFailed.value).toBe('no-marker');
  });

  // After a timeout `iframeLoaded` is still false, so writing false again on retry cannot
  // re-run the watch effect: the attempt signal is what re-arms the slow/give-up timers.
  test('a retry that stalls again times out again after a fresh give-up window', async () => {
    jest.useFakeTimers();
    try {
      const { iframeLoaded, renderFailed, machine } = outcome();
      const stop = effect(() => {
        machine.loadAttempt.value;
        if (!pageUrl.value || iframeLoaded.value) return;
        return machine.watch();
      });
      jest.advanceTimersByTime(30_000);
      expect(renderFailed.value).toBe('timeout');

      machine.markLoading();
      await Promise.resolve();
      await Promise.resolve();
      expect(renderFailed.value).toBe(null);
      jest.advanceTimersByTime(29_999);
      expect(renderFailed.value).toBe(null);
      jest.advanceTimersByTime(1);
      expect(renderFailed.value).toBe('timeout');
      stop();
    } finally {
      jest.useRealTimers();
    }
  });

  test('a retry lifts the failure, so a page that now renders is not hidden under it', async () => {
    const { iframeLoaded, renderFailed, machine, say, loaded } = outcome();
    await loaded();
    expect(renderFailed.value).toBe('no-marker');
    machine.markLoading();
    expect(renderFailed.value).toBe(null);
    say({ doc: 'b', readyState: 'interactive' });
    expect(iframeLoaded.value).toBe(true);
    expect(renderFailed.value).toBe(null);
  });

  test('a reload keeps the loader up through a late word from the page it is replacing', async () => {
    const { iframeLoaded, machine, say, loaded } = outcome();
    say({ doc: 'a', readyState: 'complete' });
    await loaded();
    machine.markLoading();
    say({ doc: 'a', readyState: 'complete' });
    expect(iframeLoaded.value).toBe(false);
    say({ doc: 'b', readyState: 'interactive' });
    expect(iframeLoaded.value).toBe(true);
  });

  // A tiny error page can finish loading before the effect that resets for its URL has run.
  test("a new page's load that beats the viewer's reset for it still decides that page", async () => {
    const { renderFailed, machine, loaded } = outcome();
    machine.syncUrl();
    pageUrl.value = 'https://example.com/next';
    await loaded();
    machine.syncUrl();
    expect(renderFailed.value).toBe('no-marker');
    pageUrl.value = 'https://example.com/';
  });

  test("a load pending when the room's page changes does not decide the new page", async () => {
    const { renderFailed, iframeLoaded, machine } = outcome();
    machine.syncUrl();
    machine.frameLoaded();
    pageUrl.value = 'https://example.com/other';
    machine.syncUrl();
    await turn();
    pageUrl.value = 'https://example.com/';
    expect(renderFailed.value).toBe(null);
    expect(iframeLoaded.value).toBe(false);
  });
});
