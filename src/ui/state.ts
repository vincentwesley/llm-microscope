// The page state that a link can carry in its #fragment: prompt, switched-off heads, steering and the picked head.
// Fragments never reach the server, so shared prompts stay out of request logs.

export interface PageState {
  prompt: string;
  /** "layer:head" keys. */
  ablate: string[];
  steer: { plus: string; minus: string; layer: number; alpha: number } | null;
  layer: number;
  head: number;
}

const N = 12;
const MAX_PROMPT = 600;
const MAX_PHRASE = 60;

const inRange = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;

function head(v: string | null): [number, number] | null {
  const m = v?.match(/^(\d{1,2})\.(\d{1,2})$/);
  if (!m) return null;
  const l = Number(m[1]);
  const h = Number(m[2]);
  return inRange(l, 0, N - 1) && inRange(h, 0, N - 1) ? [l, h] : null;
}

export function toHash(s: PageState): string {
  const q = new URLSearchParams();
  q.set("p", s.prompt);
  if (s.ablate.length) q.set("off", s.ablate.map((k) => k.replace(":", ".")).join(","));
  if (s.steer && s.steer.alpha !== 0) {
    q.set("to", s.steer.plus);
    q.set("from", s.steer.minus);
    q.set("at", String(s.steer.layer));
    q.set("x", String(s.steer.alpha));
  }
  q.set("head", `${s.layer}.${s.head}`);
  return "#" + q.toString();
}

/** Reads what it can from a fragment and ignores the rest; null when there is no prompt. */
export function fromHash(hash: string): Partial<PageState> | null {
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(hash.replace(/^#/, ""));
  } catch {
    return null;
  }
  const prompt = q.get("p");
  if (!prompt?.trim()) return null;
  const out: Partial<PageState> = { prompt: prompt.slice(0, MAX_PROMPT) };

  const off = (q.get("off") ?? "").split(",").map(head).filter((x): x is [number, number] => !!x);
  out.ablate = [...new Set(off.map(([l, h]) => `${l}:${h}`))];

  const plus = q.get("to")?.trim().slice(0, MAX_PHRASE);
  const minus = q.get("from")?.trim().slice(0, MAX_PHRASE);
  const layer = Number(q.get("at"));
  const alpha = Number(q.get("x"));
  // The strength slider moves in steps of 0.5 between -10 and 10.
  if (plus && minus && inRange(layer, 0, N - 1) && Number.isFinite(alpha) && alpha !== 0 && Math.abs(alpha) <= 10 && Number.isInteger(alpha * 2)) {
    out.steer = { plus, minus, layer, alpha };
  }

  const sel = head(q.get("head"));
  if (sel) [out.layer, out.head] = sel;
  return out;
}
