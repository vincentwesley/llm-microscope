// Scores every head for four well-known attention roles, from one run's attention patterns.
import type { Pattern } from "./attention";

export type Role = "previous" | "first" | "duplicate" | "induction";

export interface RoleInfo {
  role: Role;
  name: string;
  about: string;
}

export const ROLES: RoleInfo[] = [
  { role: "induction", name: "Induction", about: "From a repeated token, looks at what came after its earlier copy (…A B … A → B)." },
  { role: "duplicate", name: "Duplicate token", about: "Looks at earlier copies of the current token." },
  { role: "previous", name: "Previous token", about: "Looks at the token just before." },
  { role: "first", name: "First token", about: "Parks attention on the first token, often meaning “nothing to do here”." },
];

export interface HeadScore {
  layer: number;
  head: number;
  /** Mean attention (0–1) on the role's target tokens, over the positions where the role applies. */
  score: number;
}

/**
 * For each query position, the key positions a head in this role would look at.
 * Positions with no targets (e.g. a token that never appeared before) don't count towards the score.
 */
export function targets(role: Role, ids: number[]): number[][] {
  return ids.map((id, i) => {
    if (i === 0) return [];
    if (role === "previous") return [i - 1];
    if (role === "first") return [0];
    const out: number[] = [];
    for (let j = 0; j < i; j++) {
      if (ids[j] !== id) continue;
      if (role === "duplicate") out.push(j);
      else if (j + 1 < i) out.push(j + 1); // induction: the token after the earlier copy
    }
    return out;
  });
}

/** Every head's score for `role`, best first. Empty when the prompt gives the role nothing to measure. */
export function rankHeads(p: Pattern, ids: number[], role: Role): HeadScore[] {
  const { T, nLayer, nHead } = p;
  const tg = targets(role, ids.slice(0, T));
  const qs = tg.flatMap((t, i) => (t.length ? [i] : []));
  if (!qs.length) return [];
  const out: HeadScore[] = [];
  for (let l = 0; l < nLayer; l++) {
    const a = p.attn[l];
    for (let h = 0; h < nHead; h++) {
      let sum = 0;
      for (const i of qs) {
        const row = (h * T + i) * T;
        for (const j of tg[i]) sum += a[row + j];
      }
      out.push({ layer: l, head: h, score: sum / qs.length });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
