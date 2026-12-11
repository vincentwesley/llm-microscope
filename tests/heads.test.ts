import { describe, expect, it } from "vitest";
import { rankHeads, targets } from "../src/ui/heads";

/** A 1-layer, 2-head pattern where head 0 attends to the previous token and head 1 does induction. */
function pattern(ids: number[]) {
  const T = ids.length;
  const a = new Float32Array(2 * T * T);
  const tg = targets("induction", ids);
  for (let i = 0; i < T; i++) {
    a[(0 * T + i) * T + Math.max(0, i - 1)] = 1;
    const k = tg[i].length ? tg[i][tg[i].length - 1] : 0;
    a[(1 * T + i) * T + k] = 1;
  }
  return { attn: [a], T, nLayer: 1, nHead: 2 };
}

describe("head roles", () => {
  const ids = [7, 1, 2, 3, 1, 2, 3];

  it("finds each role's targets", () => {
    expect(targets("previous", ids)[3]).toEqual([2]);
    expect(targets("first", ids)[5]).toEqual([0]);
    expect(targets("duplicate", ids)[4]).toEqual([1]);
    expect(targets("induction", ids)[4]).toEqual([2]); // after the earlier " 1" came " 2"
    expect(targets("induction", ids)[1]).toEqual([]);
    // A token repeated right away has no "next" token yet.
    expect(targets("induction", [5, 5])[1]).toEqual([]);
  });

  it("ranks the matching head first", () => {
    const p = pattern(ids);
    expect(rankHeads(p, ids, "previous")[0]).toMatchObject({ layer: 0, head: 0, score: 1 });
    expect(rankHeads(p, ids, "induction")[0]).toMatchObject({ layer: 0, head: 1, score: 1 });
  });

  it("returns nothing when the prompt gives the role nothing to measure", () => {
    const once = [1, 2, 3, 4];
    expect(rankHeads(pattern(once), once, "induction")).toEqual([]);
    expect(rankHeads(pattern([9]), [9], "previous")).toEqual([]);
  });
});
