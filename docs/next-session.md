> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-22
- This session: `.devpulse.json` gives the DevPulse hub a cover picture (an existing README screenshot). Earlier today every open PR was merged into `main`, so the code is complete.
- Next step: nothing in code. Done when needs only the live URL (Cloudflare Pages).
- Waiting on Vin: Cloudflare Pages (HANDOVER.md, Cloudflare Pages step); decide whether `dependabot.yml` and CI stay (CLAUDE.md says zero Actions).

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
