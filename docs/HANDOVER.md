# Handover

## ⚠️ Your one-time steps
1. The work is merged to `main` (#7, #9). GitHub Actions is still on: CI is inlined and passed on 2026-12-11. CLAUDE.md asks for zero Actions; switching it off (Settings › Actions › General) is your call.
2. Dependabot PR #10 (dev dependencies) passes typecheck, lint, unit tests and build locally; merge or close it.
3. **Cloudflare Pages**: Workers & Pages › Create › Pages › Connect to Git › `vincentwesley/llm-microscope`, production branch `main`, build command `npm run build`, output directory `dist`, environment variable `NODE_VERSION=24`. No secrets needed.
4. Optional: a custom domain in the Pages project.
5. Optional: once the site URL is known, make `og:image` in `index.html` absolute (e.g. `https://<your-site>/og.jpg`); some link previews ignore relative images.

## Template notes
- `.github/workflows/ci.yml` is inlined (no longer calls the private `vincentwesley/house` workflow) and passes.

## State
See `docs/next-session.md` for what's done and what's next.

- e2e: grid click re-measures inside `toPass` (CI mobile-375 hit layer 10, not 11, from a stale canvas box; not reproducible locally).
