> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-16
- This session: demo GIF (`docs/demo.gif`, top of the README) and fresh README screenshots, recorded in the cloud with headless Chromium (`@sparticuz/chromium` + `playwright-core`, outside the repo). First real e2e run of the #12/#13 stack: 46/46 pass (desktop + 375 px) after fixing guess-button names (axe `label-content-name-mismatch`: "Add" + visible text + change in words, no `aria-label`) and the link test's second load (model already cached, no prompt). PR on `claude/project-thread-f0gl0y` into #13's branch, with #11 merged in.
- Next step: nothing in the code; Done when needs only the live URL.
- Waiting on Vin: merge #11 > #12 > this PR (into #13's branch) > #13; Cloudflare Pages (HANDOVER.md); merge or close Dependabot PR #10; decide whether `dependabot.yml` and CI stay (CLAUDE.md says zero Actions).

## Before anything
1. Read `CLAUDE.md`, this file, `docs/PLAN.md`, `docs/DECISIONS.md`. Check `docs/HANDOVER.md` for the owner's open steps.
2. `npm ci --ignore-scripts`, then the checks below.

## How to work here
- Identity `vincentwesley <221810966+vincentwesley@users.noreply.github.com>`, work on a `claude/...` branch.
- Checks: `npm run typecheck && npm run lint && npm test && npm run build && PW_CHROMIUM_PATH=<chromium> npm run test:e2e`. In a cloud session without `/opt/pw-browsers`: `npm i @sparticuz/chromium` in a folder outside the repo; its `executablePath()` unpacks Chromium to `/tmp/chromium` (use that as `PW_CHROMIUM_PATH`). Speed: `npm run bench -- --silent=false`.
- Zero GitHub Actions minutes: verify locally, never use CI; `[skip ci]` on head commit, PR title and merge title.

## Current state
- M1–M3 done (predictions, 144-head grid, logit lens, ablation, steering), matching the numpy fp32 reference.
- 2026-12-14 UX pass: `src/ui/explain.ts` (plain sentences, guess labels, progress text) and `src/ui/prefs.ts` (every localStorage key; names must never change). Tests in `tests/explain.test.ts`, `tests/prefs.test.ts`.
- 2026-12: faster matmul + KV cache (`Session`), Keep writing (greedy, side by side with interventions), Head roles (induction/duplicate/previous/first), shareable links in the URL fragment, favicon/OG/noscript/empty states, keyboard head grid, two-column layout at ≥1100 px.

## Known gaps
0. Done when still needs the live URL (Vin: Cloudflare Pages). README and demo GIF are done. The project stops at Done when; the gaps below are notes, not plans.
1. No WebGPU; CPU only (~1.3 s for 14 tokens in Node).
2. Logit lens is per position; no full layer × position grid.
3. The download notice asks every time something is missing while the cache works; it does not read `navigator.connection.saveData`.
4. `og:image` is relative until the site URL is known (see HANDOVER).
