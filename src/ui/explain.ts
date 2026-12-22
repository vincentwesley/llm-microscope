// Plain-language sentences for people who don't know the jargon. Pure, so they are unit-tested.
import { delta, pct, showToken } from "./format";

export interface Guess {
  token: string;
  prob: number;
  /** Probability without interventions. */
  clean: number;
}

const q = (t: string) => `“${showToken(t)}”`;

/** How sure the model is, in words, from the top guess's probability. */
export function sureness(p: number): string {
  if (p >= 0.5) return "fairly sure";
  if (p >= 0.2) return "torn between a few words";
  return "very unsure";
}

/** One sentence on the next-word list: the top guess, and what the interventions changed. */
export function predictionSummary(top: readonly Guess[], intervened: boolean): string {
  if (!top.length) return "";
  const lead = top[0];
  const first = `The model's top guess is ${q(lead.token)} at ${pct(lead.prob)}: it is ${sureness(lead.prob)}.`;
  if (!intervened) return first;
  let before = lead;
  for (const g of top) if (g.clean > before.clean) before = g;
  if (before !== lead) return `${first} Without your changes it would have picked ${q(before.token)} (${pct(before.clean)}).`;
  return `${first} Your changes didn't change the top guess (${pct(lead.clean)} without them).`;
}

/** Screen-reader label for one guess button. */
export function guessLabel(g: Guess, intervened: boolean): string {
  return `Add ${q(g.token)}, ${pct(g.prob)}${guessChange(g, intervened)}`;
}

/** The change part of a guess's label (", down 3.9 points from 45%"), read after the visible text. Empty without interventions. */
export function guessChange(g: Guess, intervened: boolean): string {
  if (!intervened) return "";
  const d = delta(g.prob, g.clean);
  return d.dir === "same" ? ", unchanged by your changes" : `, ${d.dir === "up" ? "up" : "down"} ${d.text.slice(1)} points from ${pct(g.clean)}`;
}

/** What one head looks at most from the picked token. `row` holds its attention over every key position. */
export function headSummary(row: ArrayLike<number>, tokens: readonly string[], query: number, layer: number, head: number): string {
  if (query < 0 || query >= tokens.length) return "";
  let best = 0;
  for (let j = 1; j <= query; j++) if (row[j] > row[best]) best = j;
  const who = `L${layer}H${head}`;
  const from = q(tokens[query]);
  if (query === 0) return `From ${from}, the first token, ${who} can only look at itself.`;
  const where = best === query ? "itself" : q(tokens[best]);
  let s = `From ${from}, ${who} looks mostly at ${where} (${pct(row[best])} of its attention).`;
  if (best === 0 && row[0] >= 0.5) s += " Heads often park attention on the first token when they have nothing to do.";
  return s;
}

/** At which depth the final guess takes the lead in the logit lens and keeps it. `tops[d]` is the top token after depth d. */
export function lensSummary(tops: readonly string[], finalToken: string): string {
  if (!tops.length) return "";
  let d = tops.length;
  while (d > 0 && tops[d - 1] === finalToken) d--;
  const last = tops.length - 1;
  const name = q(finalToken);
  if (d >= tops.length) return `${name} is the final guess, but it is never the top guess on the way there.`;
  if (d === 0) return `${name} is the top guess from the very start, straight from the embeddings.`;
  const layer = d - 1; // row 0 is the embeddings, row i is after block i - 1
  if (d === last) return `${name} only takes the lead after the last layer (L${layer}).`;
  return `${name} takes the lead after layer ${layer} of ${last} and keeps it to the end.`;
}

/** Download progress in words, with a percentage. Sizes in MiB, like the download notice. */
export function progressText(loaded: number, total: number, cached: boolean): string {
  const mb = (n: number) => (n / 2 ** 20).toFixed(0);
  const share = total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : 0;
  return `${cached ? "Reading the saved model" : "Downloading GPT-2 small"}: ${mb(Math.min(loaded, total))} of ${mb(total)} MB (${share}%)`;
}
