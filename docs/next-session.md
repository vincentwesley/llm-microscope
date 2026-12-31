> Update at the end of any session that changed state. Keep it lean.

## Status
- Status: In review
- Updated: 2026-12-29
- 29 Dec (builder, Inbox 548): with a phone's text at 200% on a 360 px screen the steering fields, the attention panel and its pickers, the title and the logo picker ran past the edge (grids now use minmax(0, 1fr), a block for very large text at the end of src/style.css); on a short window Shift+Tab back up the page left the "Find induction heads" chip under the sticky section links (scroll-margin-top on main's controls). Tests: e2e/text-200.spec.ts, e2e/keyboard-sticky.spec.ts. Reading-help spacing at 320 px: fine. 48 unit, 60 e2e.
- 27 Dec (builder, Inbox 399): with a Windows contrast theme on, the chosen token, head role and logo size looked like the rest; redrawn with the theme's own colours at the end of src/style.css and src/brand/logo.css (test in e2e/logo.spec.ts). Anything new that is only a background or a shadow needs a line there.
- This session: bug hunt (finecomb over model loading, cache, download notice, worker, logit lens, head switches, link state; 375 px in the browser). Draft PR fixes four real bugs, each with a test: a prompt containing `<|endoftext|>` threw instead of running; Chinese/Japanese text (and other characters split across tokens) came out as "\uFFFD" in shared links, "Use as prompt" and picked guesses; walking the head grid with the arrow keys could hit Safari's address-update cap, which threw inside redraw so the grid stopped following the keys; at 375 px and 320 px the logit-lens table widened the whole page by 10 px (sideways scroll). Also (25 Dec): the README opens with where to run it, the stage and a picture. The site's headers ask browsers to always use HTTPS.
- Next step: nothing in code. Done when needs only the live URL (Cloudflare Pages).
- Waiting on Vin: merge the bug-hunt draft; Cloudflare Pages (HANDOVER.md, Cloudflare Pages step); decide whether `dependabot.yml` and CI stay (CLAUDE.md says zero Actions).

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
- 2026-12-22 bug hunt: `src/worker/text.ts` (tokenize with `<|endoftext|>` allowed; decode tokens together for any text that goes back into the prompt box or a link; per-token labels only for display), `src/ui/hashwrite.ts` (coalesced `#fragment` writes, flushed before Copy link and on pagehide). Tests: `tests/text.test.ts`, `tests/hashwrite.test.ts`, `e2e/text.spec.ts`.
- 2026-12: faster matmul + KV cache (`Session`), Keep writing (greedy, side by side with interventions), Head roles (induction/duplicate/previous/first), shareable links in the URL fragment, favicon/OG/noscript/empty states, keyboard head grid, two-column layout at ≥1100 px.

## Known gaps
0. Done when still needs the live URL (Vin: Cloudflare Pages). README and demo GIF are done. The project stops at Done when; the gaps below are notes, not plans.
1. No WebGPU; CPU only (~1.3 s for 14 tokens in Node).
2. Logit lens is per position; no full layer × position grid.
3. The download notice asks every time something is missing while the cache works; it does not read `navigator.connection.saveData`.
4. `og:image` is relative until the site URL is known (see HANDOVER).
