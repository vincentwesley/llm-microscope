// GPT-2 forward pass in plain TypeScript, with the hook points the UI needs:
// attention patterns, the residual stream before every block (logit lens),
// per-head zero ablation and a steering vector added to the residual stream.
import type { QMat, Weights } from "./weights";

export interface RunOptions {
  /** ablate[layer][head] = true zeroes that head's output before the output projection. */
  ablate?: boolean[][];
  /** Adds alpha * vec to the residual stream entering `layer`, at every position except the first (the attention sink). */
  steer?: { layer: number; vec: Float32Array; alpha: number };
  /** Stop once the residual stream entering this layer is recorded (logits and later layers are skipped). */
  stopAt?: number;
}

export interface RunResult {
  T: number;
  /** Next-token logits at the last position. */
  logits: Float32Array;
  /** Per layer: [nHead, T, T] attention probabilities (row = query, column = key). */
  attn: Float32Array[];
  /** nLayer + 1 entries of [T, dModel]: the residual stream entering each block, then the final one. */
  resid: Float32Array[];
}

const scratch = { row: new Float32Array(0) };

/** out[t, r] = bias[r] + sum_c x[t, c] * W[r, c], with W dequantised group by group. x is [T, cols], out is [T, rows]. */
export function matmul(x: Float32Array, T: number, m: QMat, bias: Float32Array | null, out: Float32Array): void {
  if (T < 4) return matmulFew(x, T, m, bias, out);
  const { q, s, rows, cols, group } = m;
  if (scratch.row.length < cols) scratch.row = new Float32Array(cols);
  const wr = scratch.row;
  const T8 = T - (T % 8);
  for (let r = 0; r < rows; r++) {
    // Dequantise the row once, then reuse it for every token as plain float maths.
    const qo = r * cols;
    for (let c = 0, g = r * (cols / group); c < cols; c += group, g++) {
      const sg = s[g];
      for (let k = c; k < c + group; k++) wr[k] = q[qo + k] * sg;
    }
    const br = bias ? bias[r] : 0;
    // Eight tokens per pass over the row, so each weight is loaded once for eight products.
    for (let t = 0; t < T8; t += 8) {
      const x0 = t * cols, x1 = x0 + cols, x2 = x1 + cols, x3 = x2 + cols;
      const x4 = x3 + cols, x5 = x4 + cols, x6 = x5 + cols, x7 = x6 + cols;
      let p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0, p7 = 0;
      for (let c = 0; c < cols; c++) {
        const wc = wr[c];
        p0 += x[x0 + c] * wc;
        p1 += x[x1 + c] * wc;
        p2 += x[x2 + c] * wc;
        p3 += x[x3 + c] * wc;
        p4 += x[x4 + c] * wc;
        p5 += x[x5 + c] * wc;
        p6 += x[x6 + c] * wc;
        p7 += x[x7 + c] * wc;
      }
      const o = t * rows + r;
      out[o] = br + p0;
      out[o + rows] = br + p1;
      out[o + 2 * rows] = br + p2;
      out[o + 3 * rows] = br + p3;
      out[o + 4 * rows] = br + p4;
      out[o + 5 * rows] = br + p5;
      out[o + 6 * rows] = br + p6;
      out[o + 7 * rows] = br + p7;
    }
    for (let t = T8; t < T; t++) {
      const xo = t * cols;
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
      for (let c = 0; c < cols; c += 4) {
        a0 += x[xo + c] * wr[c];
        a1 += x[xo + c + 1] * wr[c + 1];
        a2 += x[xo + c + 2] * wr[c + 2];
        a3 += x[xo + c + 3] * wr[c + 3];
      }
      out[t * rows + r] = br + a0 + a1 + a2 + a3;
    }
  }
}

/** The same product for one to three tokens: dequantising whole rows first would cost more than it saves. */
function matmulFew(x: Float32Array, T: number, m: QMat, bias: Float32Array | null, out: Float32Array): void {
  const { q, s, rows, cols, group } = m;
  const ng = cols / group;
  for (let r = 0; r < rows; r++) {
    const qo = r * cols;
    const so = r * ng;
    const br = bias ? bias[r] : 0;
    for (let t = 0; t < T; t++) {
      const xo = t * cols;
      let acc = br;
      for (let g = 0; g < ng; g++) {
        const c0 = g * group;
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
        for (let c = c0; c < c0 + group; c += 4) {
          a0 += x[xo + c] * q[qo + c];
          a1 += x[xo + c + 1] * q[qo + c + 1];
          a2 += x[xo + c + 2] * q[qo + c + 2];
          a3 += x[xo + c + 3] * q[qo + c + 3];
        }
        acc += s[so + g] * (a0 + a1 + a2 + a3);
      }
      out[t * rows + r] = acc;
    }
  }
}

export function layerNorm(x: Float32Array, T: number, d: number, g: Float32Array, b: Float32Array, eps: number, out: Float32Array): void {
  for (let t = 0; t < T; t++) {
    const o = t * d;
    let mu = 0;
    for (let i = 0; i < d; i++) mu += x[o + i];
    mu /= d;
    let v = 0;
    for (let i = 0; i < d; i++) v += (x[o + i] - mu) ** 2;
    const inv = 1 / Math.sqrt(v / d + eps);
    for (let i = 0; i < d; i++) out[o + i] = (x[o + i] - mu) * inv * g[i] + b[i];
  }
}

/** GPT-2's "gelu_new" (tanh approximation). */
export function gelu(x: number): number {
  return 0.5 * x * (1 + Math.tanh(0.7978845608028654 * (x + 0.044715 * x * x * x)));
}

export function softmaxInPlace(a: Float32Array, start = 0, end = a.length): void {
  let m = -Infinity;
  for (let i = start; i < end; i++) if (a[i] > m) m = a[i];
  let sum = 0;
  for (let i = start; i < end; i++) {
    a[i] = Math.exp(a[i] - m);
    sum += a[i];
  }
  for (let i = start; i < end; i++) a[i] /= sum;
}

/** Runs a prompt from scratch and records every hook (attention, residual stream). */
export function run(w: Weights, ids: number[], opts: RunOptions = {}): RunResult {
  return new Session(w, opts, ids.length).extend(ids, true);
}

/**
 * A forward pass that can be continued: keys and values of every token seen so far are kept
 * (a KV cache), so appending tokens only computes the new positions. Interventions are fixed
 * for the life of the session.
 */
export class Session {
  /** Tokens processed so far. */
  length = 0;
  private readonly k: Float32Array[];
  private readonly v: Float32Array[];

  constructor(
    private readonly w: Weights,
    private readonly opts: RunOptions = {},
    private capacity = 64,
  ) {
    const { nLayer, dModel } = w.config;
    this.capacity = Math.max(1, Math.min(capacity, w.config.nCtx));
    this.k = Array.from({ length: nLayer }, () => new Float32Array(this.capacity * dModel));
    this.v = Array.from({ length: nLayer }, () => new Float32Array(this.capacity * dModel));
  }

  private grow(need: number): void {
    if (need <= this.capacity) return;
    const { nCtx, dModel: d } = this.w.config;
    if (need > nCtx) throw new Error(`GPT-2 reads at most ${nCtx} tokens`);
    const cap = Math.min(nCtx, Math.max(need, this.capacity * 2));
    for (let l = 0; l < this.k.length; l++) {
      const k = new Float32Array(cap * d);
      k.set(this.k[l]);
      this.k[l] = k;
      const v = new Float32Array(cap * d);
      v.set(this.v[l]);
      this.v[l] = v;
    }
    this.capacity = cap;
  }

  /**
   * Processes `ids` after the tokens already seen. With `record`, attention rows for the new
   * tokens ([nHead, Tnew, Ttotal] per layer) and the residual stream of the new tokens are kept.
   */
  extend(ids: number[], record = false): RunResult {
    const { w, opts } = this;
    const { nHead, dModel: d, eps } = w.config;
    const T = ids.length;
    const P = this.length; // position of the first new token
    if (T === 0) throw new Error("need at least one token");
    this.grow(P + T);
    const N = P + T; // keys visible to the last new token
    const dh = d / nHead;
    const scale = 1 / Math.sqrt(dh);

    const x = new Float32Array(T * d);
    const g = w.wte.group;
    for (let t = 0; t < T; t++) {
      const id = ids[t];
      for (let i = 0; i < d; i++) x[t * d + i] = w.wte.q[id * d + i] * w.wte.s[((id * d + i) / g) | 0] + w.wpe[(P + t) * d + i];
    }

    const h = new Float32Array(T * d);
    const qkv = new Float32Array(T * 3 * d);
    const z = new Float32Array(T * d);
    const tmp = new Float32Array(T * d);
    const ff = new Float32Array(T * 4 * d);
    const scores = new Float32Array(N);
    const attn: Float32Array[] = [];
    const resid: Float32Array[] = [];

    for (let l = 0; l < w.layers.length; l++) {
      const L = w.layers[l];
      if (record) resid.push(x.slice()); // recorded before steering, so resid[l] is the output of block l - 1
      if (opts.stopAt === l) return { T, logits: new Float32Array(0), attn, resid };
      if (opts.steer && opts.steer.layer === l) {
        const { vec, alpha } = opts.steer;
        // Never at absolute position 0, the attention sink.
        for (let t = P === 0 ? 1 : 0; t < T; t++) for (let i = 0; i < d; i++) x[t * d + i] += alpha * vec[i];
      }

      layerNorm(x, T, d, L.ln1g, L.ln1b, eps, h);
      matmul(h, T, L.qkv, L.qkvB, qkv);
      const K = this.k[l];
      const V = this.v[l];
      for (let t = 0; t < T; t++) {
        K.set(qkv.subarray(t * 3 * d + d, t * 3 * d + 2 * d), (P + t) * d);
        V.set(qkv.subarray(t * 3 * d + 2 * d, t * 3 * d + 3 * d), (P + t) * d);
      }
      const A = record ? new Float32Array(nHead * T * N) : null;
      z.fill(0);
      for (let hd = 0; hd < nHead; hd++) {
        const ho = hd * dh;
        const ablated = !!opts.ablate?.[l]?.[hd];
        for (let i = 0; i < T; i++) {
          const n = P + i + 1; // causal: token P + i sees keys 0..P + i
          const qo = i * 3 * d + ho;
          for (let j = 0; j < n; j++) {
            let dot = 0;
            const ko = j * d + ho;
            for (let c = 0; c < dh; c++) dot += qkv[qo + c] * K[ko + c];
            scores[j] = dot * scale;
          }
          softmaxInPlace(scores, 0, n);
          if (A) A.set(scores.subarray(0, n), (hd * T + i) * N); // later keys stay 0
          if (ablated) continue;
          const zo = i * d + ho;
          for (let j = 0; j < n; j++) {
            const p = scores[j];
            const vo = j * d + ho;
            for (let c = 0; c < dh; c++) z[zo + c] += p * V[vo + c];
          }
        }
      }
      if (A) attn.push(A);
      matmul(z, T, L.proj, L.projB, tmp);
      for (let i = 0; i < T * d; i++) x[i] += tmp[i];

      layerNorm(x, T, d, L.ln2g, L.ln2b, eps, h);
      matmul(h, T, L.fc, L.fcB, ff);
      for (let i = 0; i < ff.length; i++) ff[i] = gelu(ff[i]);
      matmul(ff, T, L.out, L.outB, tmp);
      for (let i = 0; i < T * d; i++) x[i] += tmp[i];
    }
    if (record) resid.push(x.slice());
    this.length = N;
    return { T, logits: unembed(w, x.subarray((T - 1) * d, T * d)), attn, resid };
  }
}

/** Final LayerNorm then the tied unembedding, for one residual vector. This is also the logit lens. */
export function unembed(w: Weights, r: Float32Array): Float32Array {
  const d = w.config.dModel;
  const h = new Float32Array(d);
  layerNorm(r, 1, d, w.lnfG, w.lnfB, w.config.eps, h);
  const logits = new Float32Array(w.config.vocab);
  matmul(h, 1, w.wte, null, logits);
  return logits;
}

export function softmaxStats(logits: Float32Array): { max: number; sum: number } {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  for (const v of logits) sum += Math.exp(v - max);
  return { max, sum };
}

/** Top-k indices with their softmax probabilities over the whole vocabulary. */
export function topK(logits: Float32Array, k: number, stats = softmaxStats(logits)): { id: number; logit: number; prob: number }[] {
  const { max, sum } = stats;
  const best: number[] = [];
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i];
    if (best.length === k && v <= logits[best[k - 1]]) continue;
    // Insertion into the sorted list; when full, the old last entry is shifted out.
    let at = best.length === k ? k - 1 : best.length;
    while (at > 0 && logits[best[at - 1]] < v) {
      best[at] = best[at - 1];
      at--;
    }
    best[at] = i;
  }
  return best.map((id) => ({ id, logit: logits[id], prob: Math.exp(logits[id] - max) / sum }));
}

export const END_OF_TEXT = 50256;

/**
 * Activation-addition steering vector (Turner et al. 2023): the difference between the residual
 * streams entering `layer`, averaged over each phrase's tokens. Each phrase is run after
 * <|endoftext|> so it never sits at position 0, whose residual is huge and unlike the others.
 */
export function steeringVector(w: Weights, plus: number[], minus: number[], layer: number): Float32Array {
  const d = w.config.dModel;
  const mean = (ids: number[]) => {
    const r = run(w, [END_OF_TEXT, ...ids], { stopAt: layer }).resid[layer];
    const m = new Float32Array(d);
    for (let t = 1; t <= ids.length; t++) for (let i = 0; i < d; i++) m[i] += r[t * d + i] / ids.length;
    return m;
  };
  const a = mean(plus);
  const b = mean(minus);
  return a.map((v, i) => v - b[i]);
}
