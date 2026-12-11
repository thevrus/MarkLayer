/**
 * A DOM for `bun test`. Almost everything in `lib/` reads the document —
 * `initHost` and the component tests reach for it, so the globals have to exist
 * before any module under test is loaded, which is what a preload is for.
 */
import { mock } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';

GlobalRegistrator.register({
  url: 'https://example.com/page',
  // Off by default since happy-dom 21, which leaves even an about:blank frame without a window.
  settings: { enableIframePageLoading: true },
});

// The avatar stamps import React. Vite aliases it to preact/compat; bun test does not.
// Importing compat also gives numeric styles their px under Preact 11, as in production.
const stamps = Bun.resolveSync('@winkfold/avatars/stamps', import.meta.dir);
mock.module(Bun.resolveSync('react', stamps), () => compat);
mock.module(Bun.resolveSync('react/jsx-runtime', stamps), () => jsxRuntime);
