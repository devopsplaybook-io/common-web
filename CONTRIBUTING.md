# Contributing

## Local checks

Use Node.js 22 and run the repository checks before opening a pull request:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

`npm run test:e2e` is the real-browser theme-contrast harness (Playwright,
Chromium). Install the browser once with `npx playwright install chromium`; it
needs `npm run build` first because the layer host is served from
`playground/.output`. See "Testing the theming contract" in the README.

The tests consume the generated npm tarball, not only the working tree.
`npm run build` checks the publish file list and builds the Nuxt playground.

`npm run typecheck` runs `nuxi typecheck` (`vue-tsc --noEmit`) over the shipped
sources, the playground and the tests, and fails on any type error. `PR Check`
and `Main Build` run it right after linting. The package ships raw TypeScript
and Vue sources, so this gate catches type regressions that would otherwise
surface only in a consuming application's build.

Three quality gates run with `npm test`:

- **Coverage thresholds** are enforced in `vitest.config.ts` (statements 95%,
  branches 88%, functions 99%, lines 97%) over the composables, services and
  stores shipped in the tarball. Raise the bar when coverage improves; lower it
  only with an explanation in the PR.
- **Accessibility**: `tests/accessibility.spec.ts` runs axe-core against every
  shipped component mounted in a real DOM tree and fails on violations. The
  `color-contrast` rule is disabled there because jsdom cannot compute rendered
  contrast.
- **SSR**: `tests/ssr.spec.ts` renders the shipped components in a Node
  environment with `createSSRApp` and `renderToString`, so the SSR
  compatibility promised by the README is exercised on every test run.

A fourth gate, `npm run test:e2e` (the blocking `theme-contrast` job in
`PR Check`), renders the login-with-code components in Chromium across the layer
and non-layer host modes and measures WCAG 2.2 AA contrast for their text and
button colours. `tests/contrast.spec.ts` still gates the shipped token values
themselves.

## Scope and compatibility

Keep the layer limited to UI and browser behavior that is shared by multiple
applications. Do not move app-domain components into this package. Components
must retain their accessibility semantics, and Vue APIs used by raw library
sources must be explicitly imported.

The supported framework peer dependency is Nuxt 4. A Nuxt major upgrade needs
a playground build and packed-tarball validation before the peer range changes.

## Pull requests and releases

Use conventional commit titles and include a summary and test plan in the PR.
Keep releases semantic and update `package.json` and `CHANGELOG.md` together.
Dependency-only chore bumps still get a minimal `### Changed` entry (for
example "Updated dependencies") in `CHANGELOG.md`.
The `Main Build` workflow publishes a version to public npm only when that
version does not already exist. Do not publish manually from a developer
machine.

`PR Check` and `Main Build` use repository-local copies of the shared
`common-utils` npm workflows. Both the shared `reusable-npm-pr.yml` and
`reusable-npm-merge.yml` and the local copies gate production dependencies only
(`npm audit --omit=dev --audit-level=high`) and report the full `npm audit`
informationally; the local copies are kept because they add this package's
`typecheck` gate and the Playwright `theme-contrast` job. See
[Dependency audit policy](#dependency-audit-policy).

## Dependency audit policy

CI gates only the dependencies that ship to applications:

- **Blocking**: `npm audit --omit=dev --audit-level=high` must report zero
  vulnerabilities. Runtime dependencies such as `axios` are covered by this gate.
- **Non-blocking**: the full `npm audit` (devDependencies included) also runs in
  the same job with `continue-on-error: true`. Its findings are reported in the
  workflow log and in this document; they do not fail the build.

This package is a no-build Nuxt layer: consumers receive raw sources and install
their own Nuxt, so the Nuxt build/test toolchain in `devDependencies` is never
shipped or executed inside a consuming application. A vulnerability that exists
only in that toolchain is a build-environment risk, not a runtime risk for
consumers.

Accepted development-only advisories (2026-12-16, from `npm audit --json`
against `package-lock.json`):

| Advisory | Package | Severity | Path | Status |
| --- | --- | --- | --- | --- |
| GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g | `glob` 13.0.7 (fixed in 14.0.6) | moderate | `@vue/test-utils` → `js-beautify` → `glob`; `glob` also depends on the vulnerable `minimatch` below | No non-breaking fix because `js-beautify@2.0.3` requires `glob ^13.0.6`; `--force` and overrides rejected. GHSA-3g3m-2fjr-6pw4 was fixed by the applied `13.0.6` → `13.0.7` update |
| GHSA-g3hv-75wg-m249 (fixed in 11.0.1), GHSA-c859-jr93-m5j4 (fixed in 11.0.8) | `minimatch` 10.2.6 (fixed in 11.0.8) | moderate | `@vue/test-utils` → `js-beautify` → `editorconfig`/`glob` → `minimatch`; `nuxt` → `@nuxt/nitro-server` → `nitropack` → `archiver` → `readdir-glob` → `minimatch` | Only `npm audit fix --force` (downgrades `nuxt` to 4.6.3 or `@vue/test-utils` to 2.4.11), rejected. `minimatch@11.0.10` under `@vercel/nft` → `glob@14.0.7` is not affected |
| 22 advisories: GHSA-25mm-r35j-6hgm, GHSA-mhqm-9wj8-w7r4, GHSA-jmj2-9c5q-vw73, GHSA-hqgx-p3r3-2cfg, GHSA-gvrf-jx37-rjv5, GHSA-6wwr-g865-f46r, GHSA-4pf9-5fpx-xmr6, GHSA-3wwj-8j6r-q339, GHSA-98v3-7xjr-fg83, GHSA-wpwg-r92p-fjjh, GHSA-rgjp-p5j7-w36x, GHSA-qv2w-fc3h-pm27, GHSA-mpg7-vg3p-wc3m, GHSA-ffhw-4r4q-5cwv, GHSA-7c32-79xj-j3jp, GHSA-72fp-85cc-g945, GHSA-xm6h-2993-3ch9, GHSA-9hmx-4f52-v64x, GHSA-9239-v992-p74f, GHSA-5qxq-cgm8-6j7r, GHSA-343g-5v7x-x325 (all high) and GHSA-p96f-8xj2-g85p (moderate) | `tar` 7.5.24 (fixed in 8.0.2) | high | `nuxt` → `@nuxt/nitro-server` → `nitropack` → `@vercel/nft` → `@mapbox/node-pre-gyp` → `tar` | No compatible fix: `@mapbox/node-pre-gyp@2.0.3` pins `tar ^7.4.0`, no newer stable release widens it (`2.0.4-pre.0` is a prerelease that still requires `^7.4.0`), and there is no 7.x fix; `--force` and overrides rejected |

`npm audit` reports these advisories as 14 entries (0 low, 13 moderate, 1 high)
because they aggregate through `@nuxt/nitro-server`, `@nuxt/nitro-v3-server`,
`@nuxt/vite-builder`, `@nuxt/vite-server`, `nuxt`, `nitropack`, `archiver`,
`readdir-glob`, `@vue/test-utils`, `js-beautify`, `editorconfig`, `glob`,
`minimatch` and `tar` (2 glob, 2 minimatch and 22 tar advisories). Every entry
is reachable only through `devDependencies`.

Do not silence advisories with `npm audit fix --force`, npm `overrides`, or a
Nuxt or `@vue/test-utils` downgrade. Re-run both audits after every dependency
update and refresh this table when the tree changes; remove an entry once its
toolchain ships a compatible fix. The production audit (0 vulnerabilities at
this revision) is re-checked by `PR Check` and `Main Build` on every change.

`PR Check` and `Main Build` run repository-local copies of the shared
`common-utils` npm workflows to keep the extra `typecheck` gate and the
Playwright `theme-contrast` job; the shared workflows already implement the
production-only audit gate. Folding those two gates into `common-utils` and
switching back to the shared `uses:` calls is a separate change.
