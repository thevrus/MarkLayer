# Performance log — Lighthouse 100 without changing how it looks

Goal: Performance median (3 runs) = 100 on mobile and desktop for every key page,
against a production build (`turbo run build --filter=@marklayer/worker`, served by
`wrangler dev --local --port 8787` from `apps/worker`). Accessibility, Best Practices
and SEO must not drop below baseline. No visible change: fonts, colours, spacing,
copy, images, animations and features stay as they are.

Key pages: `/` (Worker SPA landing), `/pricing`, `/features`,
`/guides/how-marklayer-works` (Astro marketing site, embedded in the Worker bundle).

Interactions that must keep working:

- Site: nav/header links, search (`DocsSearch`), copy buttons, article outline scroll-spy.
- App (`/`): paste-a-URL field (`HeroSource`) submits to the viewer, drawing tools on
  the live-board hero, nav links.

Design lock: `design-lock.spec.ts` (Playwright, 390x844 + 1440x900, full-page
screenshots, `maxDiffPixelRatio: 0.001`). Baseline recorded 2026-12-19, re-run
without `--update-snapshots` passed 8/8 unchanged — nothing masked.

## Baseline (2026-12-19, local production build)

Full-category mobile run + `./lh.sh <url>` (median of 3, performance only):

| Page | Mobile perf (median) | Desktop perf (median) | A11y | Best Practices | SEO |
|---|---|---|---|---|---|
| `/pricing` | 100 | 100 | 95 | 100 | 100 |
| `/features` | 100 | 100 | not run full | — | — |
| `/guides/how-marklayer-works` | 100 | 100 | not run full | — | — |
| `/` | 94 (runs 89/94/94) | 99 (98/100/99) | 100 | 100 | 100 |

`/` mobile metrics (median run): LCP 3.0s, FCP 1.7s, TBT 10ms, CLS 0, Speed Index
~1.7s. LCP element is the hero sky image (`/hero-dusk-sm.webp` on mobile).

Top audits on `/` (mobile, biggest first):

- `render-blocking-insight` — `assets/style-*.css` (18.7KB transfer), FCP +300ms.
- `image-delivery-insight` — `product-review-wikipedia.webp` 130KB shown at
  583x364 CSS px (saves ~109KB with responsive sizing); `hero-dusk-sm.webp`
  65KB, ~29KB of compression waste; `desk-mesa.webp` ~5KB waste.
- `unused-javascript` — `module-*.js` 130KB (63% unused), `WebSelectionPopover`
  66KB (76% unused), PostHog recorder via `/_r` relay, `portal` chunk.
- `lcp-discovery-insight` — LCP image not discoverable in the initial document:
  the hero `<img>` is rendered by the SPA after the bundle boots, so its fetch
  starts late even though it carries `fetchpriority="high"`.
- `legacy-javascript-insight` — signals inside PostHog's recorder/web-vitals
  bundles (third-party; no metric savings).

Site pages (/pricing etc.) already score 100/100 locally; their only failing
audit is the same render-blocking CSS insight at 150ms, which does not move the
rounded score. Local TTFB (~3ms via `wrangler dev`) is far below production
Cloudflare edge TTFB, so local medians are optimistic — the deployed PageSpeed
check at the end is the real-world confirmation.

## Stack research

- `apps/site`: Astro 7.4.14, static output (`format: 'file'`, `trailingSlash: 'never'`).
  No Astro integrations; a few small inline/progressive-enhancement scripts.
  Fonts are self-hosted Geist woff2 with `font-display: swap` and a preload of the
  latin face in `BaseHead.astro`.
  Official guidance: Astro images docs recommend responsive `srcset`/`sizes` and
  preloading priority images — https://docs.astro.build/en/guides/images/
- `apps/worker`: Vite 8.4 (`@cloudflare/vite-plugin`), Preact 11 SPA. `/` is a hybrid:
  Astro prerenders the shell (`apps/site/src/pages/index.astro`) and the marketing
  copy inside `#app`; Vite processes that shell and injects the hashed JS/CSS;
  `main.tsx` then replaces the prerendered content with the live app on boot.
- Turbo 2.11.13 drives builds (`turbo run build --filter=@marklayer/worker` builds
  site first, then the Worker, embeds the site pages, builds the widget).

Applicable levers, in order: (1) make the LCP hero discoverable/preloaded from the
initial HTML, (2) responsive/recompressed images at the same displayed size,
(3) render-blocking CSS, (4) unused/late JS — deferring analytics needs a decision
(see Constraints).

## Fixes

(One fix at a time; each kept only if the design lock stays green, the listed
interactions work, and the targeted metric improves with no regression.)

- Baseline committed before any fix: `lh.sh`, `design-lock.spec.ts` + snapshots,
  this file.
- `perf: preload LCP hero from shell HTML (mobile 94→97)` — added an
  `imagesrcset`/`imagesizes`/`fetchpriority="high"` image preload for the hero sky
  in `apps/site/src/pages/index.astro`, mirroring the SPA `<img>` in
  `Landing.tsx` so it downloads once. `lcp-discovery-insight` now passes
  (request discoverable in initial document). Mobile LCP 3.0s→2.3s, median
  94→97; desktop median stayed 99 (LCP 0.8s→0.7s). Design lock 8/8 green; hero
  URL form verified (submit creates a board). `verify-build.mjs` now excludes
  `<link as="image">` preloads from its internal-link scan (resource hints,
  targets live in `apps/worker/static`).
- `perf: recompress hero sky images at same dimensions (mobile 97→99, desktop 99→100)`
  — `hero-dusk-sm.webp` 65KB→29KB and `hero-dusk.webp` 186KB→79KB via
  `cwebp -q 70 -m 6`, same pixel dimensions. Design lock passes at q70 (no
  visible banding at `maxDiffPixelRatio: 0.001`). Mobile LCP 2.3s→1.8s,
  desktop LCP 0.7s→0.5s. Remaining mobile deficit is FCP (score 0.92). Hero
  is now clean in `image-delivery-insight`; `product-review-wikipedia.webp`
  (109KB waste) and `desk-mesa.webp` (5KB) remain.
- `perf: responsive demo screenshot srcset (mobile 99, image waste 109KB→18KB)`
  — added `product-review-wikipedia-sm.webp` (800w, 39KB, q75) with `srcset`/
  `sizes` in `DemoWindow.tsx`; the 1440w original stays for large displays.
  Mobile median unchanged at 99, desktop 100; targeted waste fell 109KB→18KB
  with no regression. Design lock 8/8 green.
- `perf: responsive desk wallpaper srcset (mobile 99, desk image waste cleared)`
  — added `desk-mesa-sm.webp` (800w, 5.6KB) with `srcset`/`sizes` in
  `DemoStage.tsx`. Mobile median unchanged at 99, desktop 100; `desk-mesa.webp`
  dropped out of `image-delivery-insight` entirely. Design lock 8/8 green.
- Reverted experiment (not kept): inlining the 97KB SPA stylesheet into
  `index.html` — mobile median fell 99→95 (128KB HTML delays hero discovery),
  so it was reverted uncommitted.

- Reverted experiment (not kept): cnfast 0.1.0→0.2.0. The 0.2.0 dist is smaller
  standalone (46KB vs 101KB raw), package tests pass, and a differential run of
  20,000 class-merges mined from this repo's tokens showed 0 output differences
  (the removed tagged-template API is unused here). But bundled into the worker
  app the `style-*.js` chunk grew (152KB→162KB raw, 57.5KB→61.3KB transfer),
  mobile median stayed 99 and LCP went 1.8s→1.9s. No gain, so reverted.
- Experiment (no code change): Lighthouse with PostHog requests blocked scored
  mobile 93 (LCP 3.0s) vs 99 normal. Analytics loads at idle with buffered
  captures already (`web/analytics.ts`), and blocking it hurts more than it
  helps — it is not the lever for the last point.
- Deployed baseline (local Lighthouse against `https://marklayer.app/`, pre-fix
  build): mobile median 96 (96/96/97, LCP 2.7s, FCP 1.6s), desktop 100. The
  PageSpeed API itself returned quota-exceeded without an API key, so the
  post-deploy `strategy=mobile|desktop` check still needs a key or a deploy
  followed by this same local-against-prod run.

## Summary

- Scores before: `/` mobile 94 / desktop 99; `/pricing`, `/features`,
  `/guides/how-marklayer-works` mobile 100 / desktop 100 (local production build).
  Deployed `/` before fixes: mobile 96 / desktop 100.
- Scores after (local production build): `/` mobile 99 / desktop 100; site pages
  unchanged at 100/100. Design lock green (8/8) after every kept fix; hero URL
  form verified working. Nothing masked in the design lock.
- Remaining blocker for mobile 100 on `/`: FCP (1.7s, audit score 0.92) gated by
  the 97KB render-blocking SPA stylesheet and the critical JS graph
  (main + cnfast `style` chunk + frame-protocol, all modulepreloaded). Tried and
  rejected: inlining the stylesheet (95), cnfast 0.2.0 (no gain), blocking
  analytics (93). Next candidates need a decision: a landing-only CSS split
  (build change, medium risk), or accept mobile 99 locally and re-check after
  deploy (production TTFB/compression differ from `wrangler dev`).
