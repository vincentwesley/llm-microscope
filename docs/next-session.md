> Update at the end of any session that changed state. Keep it lean.

## Before anything
1. Read `CLAUDE.md`, this file, `docs/PLAN.md`, `docs/DECISIONS.md`. Check `docs/HANDOVER.md` for the owner's open steps.
2. `npm ci --ignore-scripts`, then the checks below.

## How to work here
- Identity `vincentwesley <221810966+vincentwesley@users.noreply.github.com>`, branch `claude/relaxed-bohr-e8q7ik`.
- Checks: `npm run typecheck && npm run lint && npm test && npm run build && PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npm run test:e2e`. Speed: `npm run bench -- --silent=false`.
- Zero GitHub Actions minutes: verify locally, never use CI; `[skip ci]` on head commit, PR title and merge title.

## Current state
- M1–M3 done (predictions, 144-head grid, logit lens, ablation, steering), matching the numpy fp32 reference.
- 2026-12: faster matmul + KV cache (`Session`), Keep writing (greedy, side by side with interventions), Head roles (induction/duplicate/previous/first), shareable links in the URL fragment, favicon/OG/noscript/empty states, keyboard head grid, two-column layout at ≥1100 px.

## Known gaps
1. No WebGPU; CPU only (~1.3 s for 14 tokens in Node).
2. Logit lens is per position; no full layer × position grid.
3. First visit downloads 129 MB with no save-data prompt.
4. `og:image` is relative until the site URL is known (see HANDOVER).
