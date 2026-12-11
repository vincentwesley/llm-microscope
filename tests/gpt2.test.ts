import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { type RunOptions, run, Session, steeringVector, topK, unembed } from "../src/model/gpt2";
import { assemble, concatChunks, type Manifest, type Weights } from "../src/model/weights";

interface Ref {
  text: string;
  ids: number[];
  top10: number[];
  top10Logits: number[];
  lensTop1: number[];
  attnL5H1: number[];
}

const refs: Ref[] = JSON.parse(readFileSync("tests/fixtures/reference.json", "utf8"));
let w: Weights;

beforeAll(() => {
  const manifest: Manifest = JSON.parse(readFileSync("public/model/manifest.json", "utf8"));
  const chunks = manifest.chunks.map((c) => new Uint8Array(readFileSync(`public/model/${c.file}`)));
  w = assemble(manifest, concatChunks(manifest, chunks));
});

describe("int8 GPT-2 matches the fp32 numpy reference", () => {
  for (const ref of refs) {
    it(ref.text, () => {
      const r = run(w, ref.ids);
      const top = topK(r.logits, 10);
      expect(top[0].id).toBe(ref.top10[0]);
      // Most of the reference top 5 survive quantisation.
      const ours = new Set(top.slice(0, 5).map((t) => t.id));
      expect(ref.top10.slice(0, 5).filter((id) => ours.has(id)).length).toBeGreaterThanOrEqual(4);
      // Compare logit gaps to the top token: softmax ignores a uniform shift.
      const ours0 = r.logits[ref.top10[0]];
      ref.top10.forEach((id, i) => {
        expect(Math.abs(r.logits[id] - ours0 - (ref.top10Logits[i] - ref.top10Logits[0]))).toBeLessThan(0.6); // int8 noise; flat top-10 on the France prompt peaks near 0.54
      });

      const lens = r.resid.map((x) => topK(unembed(w, x.subarray((r.T - 1) * 768, r.T * 768)), 1)[0].id);
      expect(lens.slice(-3)).toEqual(ref.lensTop1.slice(-3));

      const row = r.attn[5].subarray((1 * r.T + r.T - 1) * r.T, (1 * r.T + r.T) * r.T);
      ref.attnL5H1.forEach((p, j) => expect(Math.abs(row[j] - p)).toBeLessThan(0.05));
    });
  }
});

describe("hooks", () => {
  const ids = refs[1].ids;
  it("attention rows are causal distributions", () => {
    const { attn, T } = run(w, ids.slice(0, 6));
    const A = attn[0];
    for (let i = 0; i < T; i++) {
      let sum = 0;
      for (let j = 0; j < T; j++) {
        if (j > i) expect(A[i * T + j]).toBe(0);
        sum += A[i * T + j];
      }
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it("ablating every head changes the prediction; ablating none does not", () => {
    const clean = run(w, ids);
    const none = run(w, ids, { ablate: Array.from({ length: 12 }, () => Array(12).fill(false)) });
    expect(Array.from(none.logits.subarray(0, 50))).toEqual(Array.from(clean.logits.subarray(0, 50)));
    const all = run(w, ids, { ablate: Array.from({ length: 12 }, () => Array(12).fill(true)) });
    expect(topK(all.logits, 1)[0].id).not.toBe(topK(clean.logits, 1)[0].id);
  });

  it("steering vectors: identical phrases give zero, different phrases move the prediction", () => {
    const love = [5896]; // " Love"
    const hate = [28334]; // " Hate"
    expect(steeringVector(w, love, love, 6).every((v) => v === 0)).toBe(true);
    const vec = steeringVector(w, love, hate, 6);
    const clean = run(w, ids);
    const steered = run(w, ids, { steer: { layer: 6, vec, alpha: 5 } });
    expect(Math.max(...steered.logits.map((v, i) => Math.abs(v - clean.logits[i])))).toBeGreaterThan(1);
    // Position 0 (the attention sink) is left alone.
    expect(steered.resid[7].subarray(0, 768)).toEqual(clean.resid[7].subarray(0, 768));
  });

  it("stopAt returns the residual stream early and unchanged", () => {
    const full = run(w, ids);
    const early = run(w, ids, { stopAt: 4 });
    expect(early.resid).toHaveLength(5);
    expect(early.resid[4]).toEqual(full.resid[4]);
    expect(early.logits).toHaveLength(0);
  });

  it("steering with alpha 0 is a no-op", () => {
    const clean = run(w, ids);
    const steered = run(w, ids, { steer: { layer: 6, vec: new Float32Array(768).fill(1), alpha: 0 } });
    expect(steered.logits[100]).toBe(clean.logits[100]);
  });
});

describe("KV cache", () => {
  const ids = refs[1].ids;
  const maxDiff = (a: Float32Array, b: Float32Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

  for (const [name, opts] of [
    ["clean", {}],
    ["ablated + steered", { ablate: [[], [], [], [], [], [], [], [], [], [false, false, false, false, false, false, true, false, false, true]], steer: { layer: 4, vec: new Float32Array(768).fill(0.05), alpha: 3 } }],
  ] as [string, RunOptions][]) {
    it(`token-by-token extension matches a full run (${name})`, () => {
      const s = new Session(w, opts, 4); // small capacity: exercises growth
      s.extend(ids.slice(0, 8));
      for (let t = 8; t < ids.length; t++) {
        const step = s.extend([ids[t]]).logits;
        expect(maxDiff(step, run(w, ids.slice(0, t + 1), opts).logits)).toBeLessThan(1e-3);
      }
      expect(s.length).toBe(ids.length);
    });
  }

  it("records attention rows against all earlier keys", () => {
    const s = new Session(w);
    s.extend(ids.slice(0, 5));
    const r = s.extend(ids.slice(5, 7), true);
    const full = run(w, ids.slice(0, 7));
    // Row for token 6, layer 9 head 9: [nHead, Tnew=2, N=7] vs [nHead, 7, 7].
    const ours = r.attn[9].subarray((9 * 2 + 1) * 7, (9 * 2 + 2) * 7);
    const ref = full.attn[9].subarray((9 * 7 + 6) * 7, (9 * 7 + 7) * 7);
    expect(maxDiff(ours, ref)).toBeLessThan(1e-5);
  });
});

describe("topK", () => {
  it("returns the largest values in order with softmax probabilities", () => {
    const top = topK(new Float32Array([1, 5, 3, 5.5, -2, 4]), 3);
    expect(top.map((t) => t.id)).toEqual([3, 1, 5]);
    expect(top[0].prob).toBeGreaterThan(top[1].prob);
    expect(top.reduce((a, t) => a + t.prob, 0)).toBeLessThan(1);
  });
});
