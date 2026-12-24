# LLM Microscope

Look inside a real language model running in your browser. Type a prompt and watch GPT-2 small predict the next word. See what each of its 144 attention heads looks at, read its guess at every layer (the logit lens), and switch heads off or steer it to see what changes.

**Live:** not yet; run it with `npm ci --ignore-scripts && npm run dev` · **Stage:** finished; only real bugs get fixed

![LLM Microscope: a preset prompt, the attention heads, switching off the name movers and the logit lens](docs/demo.gif)

Nothing to install and no server: the model runs in a Web Worker on your own device, and what you type never leaves the page.

## Use it
1. Open the site. The first visit asks before downloading the model (129 MB, shown on the button); after that it loads from your browser's cache in a second or two, without asking.
2. Type a prompt or pick an example (Names, Repeat, Count, Facts), then press **Run** (or Ctrl/⌘+Enter).
3. **Next word** lists the model's top 10 guesses with probabilities. Click one to append it and predict again.
4. **Attention heads**: each small square is one head (rows = layers 0–11, columns = heads 0–11). Inside a square, row *i* shows which earlier tokens token *i* attends to. Click a square, or use the Layer/Head pickers, to zoom in. Click a token to see what it looks at.

5. **Interventions**: switch the selected head off (or use "Switch off name movers"), or steer the model by adding the difference between two phrases at one layer. The next-word list then shows each change in percentage points against the untouched run.
6. **Logit lens**: the model's best guess after every layer for the selected token, and how likely the final answer already is at that depth.
7. **Keep writing**: the model continues your prompt for 20 tokens, always taking its top guess. With interventions on, the untouched model writes alongside, so you can compare whole sentences. **Use as prompt** carries the text on.
8. **Head roles**: the heads that most strongly act as induction, duplicate-token, previous-token and first-token heads on your prompt. Click one to inspect it. "Find induction heads" runs a repeated sentence; GPT-2 small's known induction heads (L5H5, L5H1, L7H10, L7H2) come out on top.
9. **Copy link**: the address keeps your prompt, switched-off heads, steering and picked head, so a link reopens the same view.

New to language models? Open **How it works** at the top for the three steps in plain words. Next word, Attention heads and Logit lens each start with one sentence on what they show for your prompt right now (for example "From “·to”, L9H9 looks mostly at “·Mary”"), and each panel has an **In plain words** note. The section links stay at the top of the screen as you scroll.

Keyboard: Ctrl/⌘+Enter runs the prompt; in the head grid the arrow keys pick a head; in the zoomed head ↑ and ↓ pick the token it looks from.

Try the default "Names" prompt with layer 9, head 9. It is one of the "name mover" heads found in GPT-2 small's indirect-object circuit (Wang et al. 2022), and from " to" it looks straight back at " Mary". Switch off the three name movers (L9H6, L9H9, L10H0) and " Mary" drops from 45% to 25%, and " them" takes over.

| Attention heads | Logit lens (name movers switched off) |
|---|---|
| ![All 144 heads and a zoomed head](docs/screenshots/attention-dark.jpg) | ![Logit lens table](docs/screenshots/logit-lens-dark.jpg) |

| Ablation deltas | Phone, light theme |
|---|---|
| ![Predictions with changes against the clean run](docs/screenshots/ablation-dark.jpg) | ![Mobile layout](docs/screenshots/mobile-light.jpg) |

| Keep writing (name movers switched off) | Head roles |
|---|---|
| ![Original and changed continuations side by side](docs/screenshots/keep-writing-dark.jpg) | ![Top heads for four attention roles](docs/screenshots/head-roles-dark.jpg) |

## How it works
- **Model**: OpenAI's GPT-2 small (124M parameters, 2019). The weights are converted to 8-bit (one scale per 64 weights) by `scripts/prepare-model.mjs` and split into files of 20 MiB or less, served from this site, checked with SHA-256 and cached with the Cache API.
- **Forward pass**: hand-written TypeScript (`src/model/gpt2.ts`), so every internal value is available: attention patterns, the residual stream at every layer, head switches (zero ablation) and steering (activation addition, Turner et al. 2023, averaged over each phrase's tokens and skipping the first position). It is tested against an independent numpy implementation (`scripts/reference.py`).
- **Tokenizer**: `gpt-tokenizer` (GPT-2's byte-pair encoding).

## Develop
Node 24, npm.
```bash
npm ci --ignore-scripts
npm run dev
npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e
```
First e2e run needs `npx playwright install chromium`, or set `PW_CHROMIUM_PATH` to an installed Chromium. To rebuild the weights: `npm run prepare-model` (downloads the 548 MB fp32 file from Hugging Face into `.cache/` once).

## Deploy
Cloudflare Pages via its Git integration: build `npm run build`, output `dist`, `NODE_VERSION=24`. `public/_headers` sets a strict CSP and long-term caching for the hashed model chunks.

## Secrets and network
No secrets, accounts or keys. At runtime the app fetches only from its own origin: the page, its scripts and fonts, and `/model/manifest.json` plus `/model/chunks/*.bin`. No analytics, no third-party hosts. It stores the model in the Cache API and, in `localStorage`, the theme (`theme`), whether you folded away "How it works" (`llmm.intro`) and, in browsers without the Cache API, your yes to the download (`model-download-ok`). Shared state lives in the URL fragment (`#p=…`), which browsers never send to the server.

## Credits
Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo is all rights reserved (see `NOTICE.md`), not covered by the MIT licence.

## Licence

Code: MIT (`LICENSE`). GPT-2 weights: © 2019 OpenAI, Modified MIT License (see `THIRD_PARTY_NOTICES.md`). Text shown as model output is generated by GPT-2, a small 2019 model that is often wrong and can reflect biases in its training data. The credits card art is all rights reserved (`NOTICE.md`).

Not affiliated with or endorsed by OpenAI.

Provided as is, no warranty.
