/**
 * A DOM for `bun test`. Almost everything in `lib/` reads the document —
 * `initHost` and the component tests reach for it, so the globals have to exist
 * before any module under test is loaded, which is what a preload is for.
 */
import { GlobalRegistrator } from '@happy-dom/global-registrator';
// Production loads compat at every mount, and Preact 11 adds the px to numeric styles only where it is.
import 'preact/compat';

GlobalRegistrator.register({
  url: 'https://example.com/page',
  // Off by default since happy-dom 21, which leaves even an about:blank frame without a window.
  settings: { enableIframePageLoading: true },
});
