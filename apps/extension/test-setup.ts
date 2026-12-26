/**
 * A DOM for `bun test`. Almost everything in `lib/` reads the document —
 * `initHost` and the component tests reach for it, so the globals have to exist
 * before any module under test is loaded, which is what a preload is for.
 */
import { mock } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
// Production loads compat at every mount, and Preact 11 adds the px to numeric styles only where it is.
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';

GlobalRegistrator.register({
  url: 'https://example.com/page',
  // Off by default since happy-dom 21, which leaves even an about:blank frame without a window.
  settings: { enableIframePageLoading: true },
});

// Vite aliases React to preact/compat for the bundles; bun test has no such alias, and Base UI imports React.
// Mocked here, before any test file loads, so the result does not depend on the order files run in.
const baseUi = Bun.resolveSync('@base-ui/react', import.meta.dir);
const fromBaseUi = (id: string) => Bun.resolveSync(id, baseUi);
mock.module(fromBaseUi('react'), () => compat);
mock.module(fromBaseUi('react-dom'), () => compat);
mock.module(fromBaseUi('react/jsx-runtime'), () => jsxRuntime);
