// Preact 11 appends `px` to numeric styles only where compat is loaded, and every overlay position is a bare number.
import 'preact/compat';
import { initHost } from '@ext/lib/host';
import { render } from 'preact';
import { ANALYTICS_KEY_META } from '../shared/analytics-key';
import { App } from './App';
import { initAnalytics, markReloading } from './analytics';
import { applyTheme } from './applyTheme';
import { bootFromUrl } from './boot';
import { webHost } from './host';
import { projectId } from './projects';
import { shareRoom } from './share-room';
import { noteOpMade } from './support-ui';
import { isLanding, isStillFrame } from './viewer-state';
import './style.css';

bootFromUrl();
// After `bootFromUrl`, which is what knows this is a room: the marketing page has none to share.
const inRoom = !isLanding.peek();
initHost(
  webHost({
    share: inRoom,
    // Only a project has other pages for a site-wide comment to follow onto.
    siteScope: () => inRoom && projectId.value !== null,
    actions: { onShare: () => void shareRoom(), onOpMade: noteOpMade },
  }),
);

// Old chunks are served from the archive (src/archived-asset.ts); this covers one it lacks,
// after the entry itself has loaded (web/entry-retry.js covers that). Reload into the new build, at most once a minute so a chunk that is genuinely
// unreachable (offline, blocked) still surfaces as an error instead of a reload loop.
const RELOADED_AT = 'marklayer:chunk-reload';
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    return;
  }
  // Without this Vite rethrows the failed import, and it is reported on the way out.
  event.preventDefault();
  markReloading();
  location.reload();
});

applyTheme();

// Before render, so events from the first mount are counted rather than dropped.
// Off in dev: a key in `.dev.vars` would otherwise fill PostHog with our own localhost
// sessions and replays. Nothing here is a real user.
const analyticsKey = document.querySelector<HTMLMetaElement>(`meta[name="${ANALYTICS_KEY_META}"]`)?.content;
initAnalytics({
  key: import.meta.env.DEV ? undefined : analyticsKey,
  surface: isLanding.peek() ? 'landing' : isStillFrame.value ? 'demo' : 'viewer',
});

const root = document.getElementById('app')!;
root.innerHTML = '';
render(<App />, root);
