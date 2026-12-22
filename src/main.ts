import "./style.css";
import "./credits/credits.js";
import "./brand/logo-resize";
import { applyTheme, nextTheme, type Theme } from "./theme";
import { drawGrid, drawHeat, gridHit, type HeatLayout, type Pattern } from "./ui/attention";
import { delta, pct, showToken } from "./ui/format";
import { consentKey, mb, needsConsent, noticeText, planDownload } from "./ui/download";
import { guessChange, headSummary, lensSummary, predictionSummary, progressText } from "./ui/explain";
import { readConsent, readIntroOpen, readTheme, writeConsent, writeIntroOpen, writeTheme } from "./ui/prefs";
import { rankHeads, ROLES } from "./ui/heads";
import { fromHash, toHash, type PageState } from "./ui/state";
import { hashWriter } from "./ui/hashwrite";
import { MODEL_CACHE } from "./model/loader";
import type { Manifest } from "./model/weights";
import { GEN_TOKENS, MAX_TOKENS, type GenToken, type LensReply, type Reply, type RunReply, type Steer } from "./worker/protocol";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const store = { get: () => readTheme(), set: (t: Theme) => writeTheme(t) };

// "How it works" stays folded once the user folds it.
const intro = $<HTMLDetailsElement>("#intro");
intro.open = readIntroOpen();
intro.addEventListener("toggle", () => writeIntroOpen(intro.open));
// "toggle" fires a moment after the click, so a reload straight after folding could miss it: save on the click too
// (keyboard Enter and Space on the summary are clicks as well).
intro.querySelector("summary")?.addEventListener("click", () => writeIntroOpen(!intro.open));

const themeBtn = $<HTMLButtonElement>("#theme");
function syncTheme(t: Theme): void {
  applyTheme(t);
  themeBtn.setAttribute("aria-pressed", String(t === "light"));
  themeBtn.textContent = t === "light" ? "Dark theme" : "Light theme";
}
syncTheme(store.get());
themeBtn.addEventListener("click", () => {
  const t = nextTheme(store.get());
  store.set(t);
  syncTheme(t);
  redraw(); // canvas colours come from the theme tokens
});

// ---- state ----
const statusChip = $("#status-chip");
const statusText = $("#status-text");
const statusBar = $<HTMLProgressElement>("#status-bar");
const runBtn = $<HTMLButtonElement>("#run");
const promptEl = $<HTMLTextAreaElement>("#prompt");

let ready = false;
let last: RunReply | null = null;
// L9H9 is a "name mover" head from the indirect-object circuit: from " to" it looks back at " Mary".
const sel = { layer: 9, head: 9, query: -1 };
/** Ablated heads as "layer:head" keys. */
const ablated = new Set<string>();
const NAME_MOVERS = ["9:6", "9:9", "10:0"];

// ---- model worker: one job at a time; only the latest run and latest lens wait ----
const worker = new Worker(new URL("./worker/model.worker.ts", import.meta.url), { type: "module" });
let busy = false;
let jobId = 0;
let pendingRun: { text?: string; ids?: number[] } | null = null;
let pendingLens: number | null = null;
let pendingGen = false;
/** Id of the generation in progress, 0 when none. */
let genJob = 0;

type ModelState = "ask" | "loading" | "ready" | "error";
const WAITING: Record<ModelState, string> = {
  ask: "Download the model above to start.",
  loading: "Loading the model…",
  ready: "Running…",
  error: "The model didn't load. See the message at the top.",
};
const retryBtn = $<HTMLButtonElement>("#retry");
/** What "Try again" does after an error; null hides the button. */
let retry: (() => void) | null = null;

function setStatus(chip: string, text: string, state: ModelState): void {
  statusChip.textContent = chip;
  statusText.textContent = text;
  $("#status-card").dataset.state = state;
  document.body.dataset.model = state;
  // Placeholders say what the page is waiting for (they are replaced by the first run).
  document.querySelectorAll<HTMLElement>("[data-waiting]").forEach((e) => (e.textContent = WAITING[state]));
  retryBtn.hidden = state !== "error" || !retry;
}

/** Result panels dim and report busy while a run is on its way. */
const RESULTS = ["#s-preds", "#s-attn", "#s-lens", "#s-roles"];
function setRunning(on: boolean): void {
  for (const id of RESULTS) {
    const e = $(id);
    if (on) e.setAttribute("aria-busy", "true");
    else e.removeAttribute("aria-busy");
  }
}

function idle(): void {
  busy = false;
  setRunning(false);
  runBtn.disabled = !ready;
  runBtn.textContent = "Run";
  genDone();
  flush();
}

worker.onmessage = (e: MessageEvent<Reply>) => {
  const m = e.data;
  if (m.type === "progress") {
    statusBar.value = m.total > 0 ? m.loaded / m.total : 0;
    setStatus("Loading", progressText(m.loaded, m.total, m.cached), "loading");
  } else if (m.type === "ready") {
    ready = true;
    statusBar.value = 1;
    retry = null;
    setStatus("Ready", `GPT-2 small loaded in ${(m.ms / 1000).toFixed(1)} s. Runs on your CPU.`, "ready");
    runBtn.disabled = false;
    request({ text: promptEl.value });
  } else if (m.type === "result") {
    show(m);
    idle();
  } else if (m.type === "lens") {
    showLens(m);
    idle();
  } else if (m.type === "token") {
    showGenToken(m);
  } else if (m.type === "done") {
    $("#gen-info").textContent = m.stopped ? "Stopped." : "Done. Greedy decoding: the model always takes its top guess, so it often repeats itself.";
    idle();
  } else {
    if (!ready) {
      retry = () => void prepareLoad();
      setStatus("Error", `Could not load the model: ${m.message}`, "error");
    }
    else $("#run-info").textContent = m.message;
    idle();
  }
};
worker.onerror = () => {
  retry = null; // a worker that can't start won't start on a second try either
  setStatus("Error", "The model worker failed to start. Try a recent Chrome, Edge, Firefox or Safari.", "error");
};

// ---- first download: say how big it is and wait for a click; skip that once it's all cached ----
const MODEL_BASE = `${import.meta.env.BASE_URL}model/`;
const downloadBtn = $<HTMLButtonElement>("#download");
let consent = "";

function startLoad(): void {
  downloadBtn.hidden = true;
  setStatus("Loading", "Loading GPT-2 small…", "loading");
  worker.postMessage({ type: "load", base: MODEL_BASE });
}

/** Which chunks the Cache API already holds; null when this browser can't cache them. */
async function cachedChunks(files: string[]): Promise<Set<string> | null> {
  try {
    if (!("caches" in self)) return null;
    const cache = await caches.open(MODEL_CACHE);
    const hits = await Promise.all(files.map((f) => cache.match(new URL(MODEL_BASE + f, location.href).href)));
    return new Set(files.filter((_, i) => hits[i]));
  } catch {
    return null; // private mode or blocked storage
  }
}

async function prepareLoad(): Promise<void> {
  let manifest: Manifest;
  try {
    const res = await fetch(`${MODEL_BASE}manifest.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    manifest = (await res.json()) as Manifest;
  } catch (err) {
    retry = () => void prepareLoad();
    setStatus("Error", `Could not load the model: manifest: ${err instanceof Error ? err.message : String(err)}`, "error");
    return;
  }
  const cached = await cachedChunks(manifest.chunks.map((c) => c.file));
  const plan = planDownload(manifest.chunks, (f) => cached?.has(f) ?? false);
  consent = consentKey(manifest.chunks);
  const remembered = readConsent() === consent;
  if (!needsConsent(plan, cached !== null, remembered)) return startLoad();
  setStatus("Download needed", noticeText(plan, cached !== null), "ask");
  downloadBtn.textContent = `Download ${mb(plan.missing)} MB`;
  downloadBtn.hidden = false;
}

downloadBtn.addEventListener("click", () => {
  writeConsent(consent); // blocked storage: we just ask again next time
  startLoad();
  statusText.focus(); // the button is gone; keep keyboard and screen-reader users on the progress
});
retryBtn.addEventListener("click", () => {
  const again = retry;
  retry = null;
  retryBtn.hidden = true;
  setStatus("Loading", "Trying again…", "loading");
  again?.();
});
void prepareLoad();

function request(r: { text?: string; ids?: number[] }): void {
  pendingRun = r;
  pendingLens = null; // a new run supersedes any lens on the old one
  pendingGen = false;
  if (genJob) worker.postMessage({ type: "stop" }); // and any writing from the old prompt
  flush();
}
function requestLens(pos: number): void {
  pendingLens = pos;
  flush();
}
/** Re-runs the current tokens with the current interventions. */
function rerun(): void {
  if (last) request({ ids: last.ids });
}

function steer(): Steer | null {
  const alpha = Number($<HTMLInputElement>("#steer-alpha").value);
  const plus = $<HTMLInputElement>("#steer-plus").value.trim();
  const minus = $<HTMLInputElement>("#steer-minus").value.trim();
  if (!alpha || !plus || !minus) return null; // incomplete: run without steering rather than erroring
  return {
    plus,
    minus,
    layer: Number($<HTMLSelectElement>("#steer-layer").value),
    alpha,
  };
}

function interventions() {
  return { ablate: [...ablated].map((k) => k.split(":").map(Number) as [number, number]), steer: steer() };
}

function flush(): void {
  if (busy || !ready) return;
  if (pendingRun) {
    busy = true;
    runBtn.disabled = true;
    runBtn.textContent = "Running…";
    $("#run-info").textContent = "";
    setRunning(true);
    worker.postMessage({ type: "run", id: ++jobId, ...pendingRun, ...interventions() });
    pendingRun = null;
  } else if (pendingGen && last) {
    busy = true;
    pendingGen = false;
    genJob = ++jobId;
    startGen(last);
    worker.postMessage({ type: "generate", id: genJob, ids: last.ids, steps: GEN_TOKENS, ...interventions() });
  } else if (pendingLens !== null && last) {
    busy = true;
    worker.postMessage({ type: "lens", id: ++jobId, pos: pendingLens });
    pendingLens = null;
  }
}

$("#prompt-form").addEventListener("submit", (e) => {
  e.preventDefault();
  request({ text: promptEl.value });
});
promptEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) request({ text: promptEl.value });
});
document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) =>
  b.addEventListener("click", () => {
    promptEl.value = b.dataset.preset!;
    request({ text: promptEl.value });
  }),
);

// ---- rendering ----
function pattern(r: RunReply): Pattern {
  return { attn: r.attn, T: r.ids.length, nLayer: r.nLayer, nHead: r.nHead };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

// ---- keep writing ----
const genBtn = $<HTMLButtonElement>("#gen");
const genStop = $<HTMLButtonElement>("#gen-stop");
const genOut = $("#gen-out");
/** The prompt each stream continues, and the text written so far. */
let gen: { prompt: string; text: [string, string] } | null = null;

function startGen(r: RunReply): void {
  const two = r.intervened;
  gen = { prompt: r.text, text: ["", ""] };
  genBtn.disabled = true;
  genStop.hidden = false;
  $("#gen-info").textContent = "Writing…";
  genOut.classList.toggle("gen--two", two);
  const cols = (two ? [0, 1] : [0]).map((stream) => {
    const col = el("div", `gen__col${stream ? " gen__col--changed" : ""}`);
    col.dataset.stream = String(stream);
    if (two) col.append(el("h3", "", stream ? "With your changes" : "Original"));
    const p = el("p", "gen__text mono");
    p.append(el("span", "gen__prompt", gen!.prompt), el("span", "gen__new"));
    const use = el("button", "hs-chip", "Use as prompt");
    use.type = "button";
    use.hidden = true;
    use.addEventListener("click", () => {
      if (!gen) return;
      promptEl.value = gen.prompt + gen.text[stream];
      request({ text: promptEl.value });
    });
    col.append(p, use);
    return col;
  });
  genOut.replaceChildren(...cols);
}

function showGenToken(m: GenToken): void {
  if (m.id !== genJob || !gen) return;
  gen.text[m.stream] = m.text;
  const col = genOut.querySelector<HTMLElement>(`[data-stream="${m.stream}"]`);
  if (col) col.querySelector(".gen__new")!.textContent = m.text;
}

function genDone(): void {
  if (!genJob) return;
  genJob = 0;
  genStop.hidden = true;
  genBtn.disabled = !last;
  genOut.querySelectorAll<HTMLButtonElement>(".hs-chip").forEach((b) => (b.hidden = false));
}

genBtn.addEventListener("click", () => {
  pendingGen = true;
  flush();
});
genStop.addEventListener("click", () => {
  if (genJob) worker.postMessage({ type: "stop" });
});

function show(r: RunReply): void {
  // Text written from an earlier prompt or earlier interventions no longer matches.
  gen = null;
  genOut.replaceChildren();
  $("#gen-info").textContent = "";
  genBtn.disabled = false;
  $<HTMLButtonElement>("#share").disabled = false;
  $("#share-info").textContent = "";
  const sameTokens = last?.ids.join() === r.ids.join();
  last = r;
  if (!sameTokens || sel.query >= r.ids.length) sel.query = r.ids.length - 1;
  $("#run-info").textContent =
    `${r.ids.length} tokens · ${(r.ms / 1000).toFixed(2)} s` +
    (r.intervened ? " · with interventions" : "") +
    (r.truncated ? ` · kept the last ${MAX_TOKENS} tokens` : "");

  $("#tokens").replaceChildren(
    ...r.tokens.map((t, i) => {
      const b = el("button", "tok mono", showToken(t));
      b.type = "button";
      b.title = `Token ${i}, id ${r.ids[i]}`;
      b.addEventListener("click", () => {
        sel.query = i;
        redraw();
        requestLens(i);
      });
      return b;
    }),
  );

  $("#preds").replaceChildren(
    ...r.top.map((p) => {
      const li = document.createElement("li");
      const b = el("button", "pred");
      b.type = "button";
      b.style.setProperty("--p", String(p.prob));
      b.title = `Add "${p.token}" to the prompt`;
      const val = el("span", "pred__p mono", pct(p.prob));
      if (r.intervened) {
        const d = delta(p.prob, p.clean);
        const dv = el("span", `pred__d mono pred__d--${d.dir}`, d.text);
        dv.title = `${pct(p.clean)} without interventions`;
        dv.setAttribute("aria-hidden", "true"); // read out in words by the note below
        val.prepend(dv);
      }
      // Name = "Add" + the visible text + the change in words, so it starts with what is on screen (WCAG 2.5.3).
      b.append(el("span", "sr-only", "Add "), el("span", "pred__tok mono", showToken(p.token)), val);
      const note = guessChange(p, r.intervened);
      if (note) b.append(el("span", "sr-only", note));
      b.addEventListener("click", () => {
        // Swap the run's own text for it plus the token, decoded together, so a character split across tokens
        // (Chinese, Japanese, many emoji) comes out whole once its last piece is picked.
        const box = promptEl.value;
        promptEl.value = box.endsWith(r.text) ? box.slice(0, box.length - r.text.length) + p.text : box + p.token;
        request({ ids: [...r.ids, p.id] });
      });
      li.append(b);
      return li;
    }),
  );
  $("#pred-summary").textContent = predictionSummary(r.top, r.intervened);
  renderRoles(r);
  redraw();
  requestLens(sel.query);
}

// ---- head roles ----
const REPEAT = "The quick brown fox jumps over the lazy dog. The quick brown fox jumps over the lazy";
function renderRoles(r: RunReply): void {
  $("#roles").replaceChildren(
    ...ROLES.map(({ role, name, about }) => {
      const box = el("div", "role");
      const top = rankHeads(pattern(r), r.ids, role).slice(0, 4);
      const chips = el("div", "chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", `${name} heads`);
      if (!top.length) chips.append(el("span", "hint", "Nothing to measure here: no token repeats. Try “Find induction heads”."));
      for (const h of top) {
        const b = el("button", "hs-chip", `L${h.layer}H${h.head}`);
        b.type = "button";
        b.dataset.head = `${h.layer}:${h.head}`;
        b.append(el("span", "role__score", pct(h.score)));
        b.title = `Mean attention on ${name.toLowerCase()} targets: ${pct(h.score)}`;
        b.addEventListener("click", () => {
          sel.layer = h.layer;
          sel.head = h.head;
          redraw();
          $("#h-attn").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        });
        chips.append(b);
      }
      box.append(el("h3", "", name), el("p", "hint", about), chips);
      return box;
    }),
  );
}
$("#find-induction").addEventListener("click", () => {
  promptEl.value = REPEAT;
  request({ text: REPEAT });
});

const lensBody = $("#lens");
function showLens(m: LensReply): void {
  if (!last || m.pos !== sel.query) return; // stale
  $("#lens-pos").textContent = `“${showToken(last.tokens[m.pos])}” (token ${m.pos})`;
  $("#lens-final").textContent = showToken(m.finalToken);
  $("#lens-summary").textContent = lensSummary(m.rows.map((row) => row.top[0].token), m.finalToken);
  lensBody.replaceChildren(
    ...m.rows.map((row, i) => {
      const tr = document.createElement("tr");
      const th = el("th", "mono", i === 0 ? "embed" : `L${i - 1}`);
      th.title = i === 0 ? "Token + position embeddings" : `After block ${i - 1}`;
      th.scope = "row";
      const top = row.top[0];
      const best = el("td", "lens__top mono", showToken(top.token));
      best.title = pct(top.prob);
      if (top.token === m.finalToken) best.classList.add("is-final");
      const more = el("td", "lens__more mono", row.top.slice(1).map((t) => showToken(t.token)).join("  "));
      const fin = el("td", "");
      const wrap = el("div", "lens__bar");
      const bar = el("span", "bar");
      bar.style.setProperty("--p", String(row.final));
      wrap.append(bar, el("span", "mono", pct(row.final)));
      fin.append(wrap);
      tr.append(th, best, more, fin);
      return tr;
    }),
  );
}

const grid = $<HTMLCanvasElement>("#grid");
const heat = $<HTMLCanvasElement>("#heat");
const layerSel = $<HTMLSelectElement>("#layer");
const headSel = $<HTMLSelectElement>("#head");
const steerLayer = $<HTMLSelectElement>("#steer-layer");
let heatLayout: HeatLayout | null = null;

for (let i = 0; i < 12; i++) {
  layerSel.add(new Option(String(i), String(i)));
  headSel.add(new Option(String(i), String(i)));
  steerLayer.add(new Option(String(i), String(i)));
}
steerLayer.value = "6";
layerSel.value = String(sel.layer);
headSel.value = String(sel.head);
layerSel.addEventListener("change", () => {
  sel.layer = Number(layerSel.value);
  redraw();
});
headSel.addEventListener("change", () => {
  sel.head = Number(headSel.value);
  redraw();
});

function redraw(): void {
  renderAblated();
  if (!last) return;
  syncHash(last);
  const p = pattern(last);
  layerSel.value = String(sel.layer);
  headSel.value = String(sel.head);
  drawGrid(grid, p, sel, ablated);
  gridReadout.textContent = headLabel(sel.layer, sel.head);
  heatLayout = drawHeat(heat, p, sel.layer, sel.head, last.tokens, sel.query);
  heat.setAttribute("aria-label", `Attention pattern of layer ${sel.layer}, head ${sel.head}`);

  document.querySelectorAll<HTMLButtonElement>("#roles [data-head]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.head === `${sel.layer}:${sel.head}`)));
  document.querySelectorAll<HTMLButtonElement>("#tokens .tok").forEach((b, i) => b.setAttribute("aria-pressed", String(i === sel.query)));
  $("#query-label").textContent = `“${showToken(last.tokens[sel.query])}”`;
  const T = p.T;
  const row = p.attn[sel.layer].subarray((sel.head * T + sel.query) * T, (sel.head * T + sel.query + 1) * T);
  $("#attn-summary").textContent = headSummary(row, last.tokens, sel.query, sel.layer, sel.head);
  $("#attn-text").replaceChildren(
    ...last.tokens.map((t, j) => {
      const s = el("span", "w mono", t);
      if (j <= sel.query) {
        s.style.setProperty("--w", String(Math.sqrt(row[j])));
        s.title = `${pct(row[j])} of L${sel.layer}H${sel.head}'s attention`;
      } else {
        s.classList.add("w--future");
        s.title = "Later tokens can't be seen";
      }
      return s;
    }),
  );
}

// ---- interventions ----
const ablateBtn = $<HTMLButtonElement>("#ablate-toggle");
function renderAblated(): void {
  const key = `${sel.layer}:${sel.head}`;
  ablateBtn.setAttribute("aria-pressed", String(ablated.has(key)));
  ablateBtn.textContent = `${ablated.has(key) ? "Switch on" : "Switch off"} L${sel.layer}H${sel.head}`;
  const box = $("#ablated");
  if (!ablated.size) {
    box.replaceChildren(el("span", "hint", "None. Pick a head under Attention heads and switch it off."));
    return;
  }
  const keys = [...ablated].sort((a, b) => {
    const [la, ha] = a.split(":").map(Number);
    const [lb, hb] = b.split(":").map(Number);
    return la - lb || ha - hb;
  });
  box.replaceChildren(
    ...keys.map((k) => {
      const [l, h] = k.split(":");
      const b = el("button", "hs-chip chip--off", `L${l}H${h} `);
      const x = el("span", "", "×");
      x.setAttribute("aria-hidden", "true");
      b.append(x);
      b.type = "button";
      b.title = `Switch L${l}H${h} back on`;
      b.addEventListener("click", () => {
        ablated.delete(k);
        redraw();
        rerun();
      });
      return b;
    }),
  );
}
ablateBtn.addEventListener("click", () => {
  const key = `${sel.layer}:${sel.head}`;
  if (!ablated.delete(key)) ablated.add(key);
  redraw();
  rerun();
});
$("#ablate-movers").addEventListener("click", () => {
  NAME_MOVERS.forEach((k) => ablated.add(k));
  redraw();
  rerun();
});
$("#ablate-clear").addEventListener("click", () => {
  if (!ablated.size) return;
  ablated.clear();
  redraw();
  rerun();
});

const alphaEl = $<HTMLInputElement>("#steer-alpha");
const syncAlpha = () => {
  $("#steer-alpha-out").textContent = alphaEl.value === "0" ? "off" : alphaEl.value;
};
alphaEl.addEventListener("input", syncAlpha);
syncAlpha(); // browsers may restore the slider on reload
for (const id of ["#steer-alpha", "#steer-layer", "#steer-plus", "#steer-minus"]) {
  $(id).addEventListener("change", () => {
    if (id === "#steer-alpha" || steer()) rerun();
  });
}

const gridReadout = $("#grid-readout");
function headLabel(layer: number, head: number): string {
  return `Layer ${layer}, head ${head}${ablated.has(`${layer}:${head}`) ? " (switched off)" : ""}`;
}
grid.addEventListener("pointermove", (e) => {
  if (!last) return;
  const r = grid.getBoundingClientRect();
  const hit = gridHit(grid, pattern(last), e.clientX - r.left, e.clientY - r.top);
  gridReadout.textContent = hit ? `${headLabel(hit.layer, hit.head)} · click to pick` : headLabel(sel.layer, sel.head);
});
grid.addEventListener("pointerleave", () => {
  gridReadout.textContent = headLabel(sel.layer, sel.head);
});
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
grid.addEventListener("keydown", (e) => {
  const d = ARROWS[e.key];
  if (!d || !last) return;
  e.preventDefault();
  sel.layer = Math.min(last.nLayer - 1, Math.max(0, sel.layer + d[0]));
  sel.head = Math.min(last.nHead - 1, Math.max(0, sel.head + d[1]));
  redraw();
});

grid.addEventListener("click", (e) => {
  if (!last) return;
  const r = grid.getBoundingClientRect();
  const hit = gridHit(grid, pattern(last), e.clientX - r.left, e.clientY - r.top);
  if (!hit) return;
  sel.layer = hit.layer;
  sel.head = hit.head;
  redraw();
});

const readout = $("#heat-readout");
heat.addEventListener("pointermove", (e) => {
  if (!last || !heatLayout) return;
  const r = heat.getBoundingClientRect();
  const { left, top, cell } = heatLayout;
  const j = Math.floor((e.clientX - r.left - left) / cell);
  const i = Math.floor((e.clientY - r.top - top) / cell);
  const T = last.ids.length;
  if (i < 0 || j < 0 || i >= T || j >= T) return;
  const v = last.attn[sel.layer][(sel.head * T + i) * T + j];
  readout.textContent = `${showToken(last.tokens[i])} → ${showToken(last.tokens[j])}: ${j > i ? "masked" : pct(v)}`;
});
// Up and down pick the row (the token the head looks from), like clicking a row.
heat.addEventListener("keydown", (e) => {
  if (!last || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
  e.preventDefault();
  const i = Math.min(last.ids.length - 1, Math.max(0, sel.query + (e.key === "ArrowUp" ? -1 : 1)));
  if (i === sel.query) return;
  sel.query = i;
  redraw();
  readout.textContent = `Looking from ${showToken(last.tokens[i])} (token ${i})`;
  requestLens(i);
});
heat.addEventListener("click", (e) => {
  if (!last || !heatLayout) return;
  const r = heat.getBoundingClientRect();
  const i = Math.floor((e.clientY - r.top - heatLayout.top) / heatLayout.cell);
  if (i >= 0 && i < last.ids.length) {
    sel.query = i;
    redraw();
    requestLens(i);
  }
});

let resizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(redraw, 120);
});
renderAblated();

// ---- shareable link ----
/** The fragment this page last wrote, so our own updates don't trigger a reload of state. */
let ownHash = "";
const hashes = hashWriter({
  current: () => location.hash,
  replace: (h) => {
    ownHash = h;
    history.replaceState(null, "", h);
  },
  now: () => performance.now(),
  later: (fn, ms) => window.setTimeout(fn, ms),
});
function syncHash(r: RunReply): void {
  hashes.set(toHash({ prompt: r.text, ablate: [...ablated], steer: steer(), layer: sel.layer, head: sel.head }));
}
// A write still waiting when the tab closes would otherwise be lost from the address (and from history).
window.addEventListener("pagehide", () => hashes.flush());

function applyState(s: Partial<PageState>): void {
  if (s.prompt !== undefined) promptEl.value = s.prompt;
  ablated.clear();
  s.ablate?.forEach((k) => ablated.add(k));
  if (s.layer !== undefined && s.head !== undefined) [sel.layer, sel.head] = [s.layer, s.head];
  if (s.steer) {
    $<HTMLInputElement>("#steer-plus").value = s.steer.plus;
    $<HTMLInputElement>("#steer-minus").value = s.steer.minus;
    steerLayer.value = String(s.steer.layer);
    alphaEl.value = String(s.steer.alpha);
  } else alphaEl.value = "0";
  syncAlpha();
  layerSel.value = String(sel.layer);
  headSel.value = String(sel.head);
  renderAblated();
}

const linked = fromHash(location.hash);
if (linked) applyState(linked);
window.addEventListener("hashchange", () => {
  if (location.hash === ownHash) return;
  const s = fromHash(location.hash);
  if (!s) return;
  applyState(s);
  request({ text: promptEl.value });
});

const shareInfo = $("#share-info");
$("#share").addEventListener("click", async () => {
  hashes.flush(); // copy the current state, not the one from before the last few changes
  try {
    await navigator.clipboard.writeText(location.href);
    shareInfo.textContent = "Link copied.";
  } catch {
    shareInfo.textContent = "Couldn't copy: use the address bar.";
  }
});
