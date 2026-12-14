> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-14
- This session: UX pass for non-experts, draft PR on `claude/project-thread-clp19n` stacked on the download-notice PR #12: "How it works" intro (fold remembered, key `llmm.intro`), sticky section links, a plain sentence on top of Next word / Attention / Logit lens (`src/ui/explain.ts`), "In plain words" notes, panels that say what they wait for, Try again after a failed load, dimmed panels while running, guess buttons labelled with their change, keyboard rows on the zoomed head, bigger tap targets. localStorage moved behind `src/ui/prefs.ts` with the same key names. typecheck, lint, 41 unit tests (9 new), build pass; e2e (2 new tests) and screenshots not run (no browser in the cloud).
- Next step: run e2e and look at it in dark, light and 375 px; retake the README screenshots (the panels gained a summary line).
- Waiting on Vin: review and merge #12, then the UX draft PR; Cloudflare Pages (HANDOVER.md); merge or close Dependabot PR #10; decide whether `dependabot.yml` and CI stay (CLAUDE.md says zero Actions).

## Before anything
1. Read `CLAUDE.md`, this file, `docs/PLAN.md`, `docs/DECISIONS.md`. Check `docs/HANDOVER.md` for the owner's open steps.
2. `npm ci --ignore-scripts`, then the checks below.

## How to work here
- Identity `vincentwesley <221810966+vincentwesley@users.noreply.github.com>`, work on a `claude/...` branch.
- Checks: `npm run typecheck && npm run lint && npm test && npm run build && PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npm run test:e2e`. Speed: `npm run bench -- --silent=false`.
- Zero GitHub Actions minutes: verify locally, never use CI; `[skip ci]` on head commit, PR title and merge title.

## Current state
- M1–M3 done (predictions, 144-head grid, logit lens, ablation, steering), matching the numpy fp32 reference.
- 2026-12-14 UX pass: `src/ui/explain.ts` (plain sentences, guess labels, progress text) and `src/ui/prefs.ts` (every localStorage key; names must never change). Tests in `tests/explain.test.ts`, `tests/prefs.test.ts`.
- 2026-12: faster matmul + KV cache (`Session`), Keep writing (greedy, side by side with interventions), Head roles (induction/duplicate/previous/first), shareable links in the URL fragment, favicon/OG/noscript/empty states, keyboard head grid, two-column layout at ≥1100 px.

## Known gaps
0. Done when still needs the live URL and a demo GIF (README has screenshots). The project stops at Done when; the gaps below are notes, not plans.
1. No WebGPU; CPU only (~1.3 s for 14 tokens in Node).
2. Logit lens is per position; no full layer × position grid.
3. The download notice asks every time something is missing while the cache works; it does not read `navigator.connection.saveData`.
4. `og:image` is relative until the site URL is known (see HANDOVER).
