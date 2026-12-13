/**
 * A DOM for `bun test`. Almost everything in `lib/` reads the document —
 * `initHost` and the component tests reach for it, so the globals have to exist
 * before any module under test is loaded, which is what a preload is for.
 */
import { mock } from 'bun:test';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import * as compat from 'preact/compat';
import * as jsxRuntime from 'preact/jsx-runtime';

GlobalRegistrator.register({ url: 'https://example.com/page' });

// The avatar stamps import React. Vite aliases it to preact/compat; bun test does not.
const stamps = Bun.resolveSync('@winkfold/avatars/stamps', import.meta.dir);
mock.module(Bun.resolveSync('react', stamps), () => compat);
mock.module(Bun.resolveSync('react/jsx-runtime', stamps), () => jsxRuntime);
