// Messages between the page and the model worker.
import type { Progress } from "../model/loader";

export const MAX_TOKENS = 64;
/** Tokens written per "Keep writing" click. */
export const GEN_TOKENS = 20;

export interface Prediction {
  id: number;
  token: string;
  /** The run's tokens plus this one, decoded together (what the prompt box shows after picking it). */
  text: string;
  prob: number;
  /** Probability of the same token without interventions. */
  clean: number;
}

export interface Steer {
  /** The steering vector is resid(plus) - resid(minus) at the last token, entering `layer`. */
  plus: string;
  minus: string;
  layer: number;
  alpha: number;
}

export interface Interventions {
  /** [layer, head] pairs to zero out. */
  ablate: [number, number][];
  steer: Steer | null;
}

export type Request =
  | { type: "load"; base: string }
  | ({ type: "run"; id: number; text?: string; ids?: number[] } & Interventions)
  | { type: "lens"; id: number; pos: number }
  /** Greedy continuation of `ids`; also writes an untouched version when interventions are on. */
  | ({ type: "generate"; id: number; ids: number[]; steps: number } & Interventions)
  /** Ends the current generation after the step in progress. */
  | { type: "stop" };

export interface RunReply {
  type: "result";
  id: number;
  ids: number[];
  /** One label per token; a character split across tokens shows as "\uFFFD". */
  tokens: string[];
  /** The tokens decoded together, so split characters stay whole (for the prompt box and the shared link). */
  text: string;
  /** True when the prompt was cut to the last MAX_TOKENS tokens. */
  truncated: boolean;
  /** True when ablations or steering changed this run. */
  intervened: boolean;
  top: Prediction[];
  /** Per layer: [nHead, T, T] attention probabilities (of the intervened run). */
  attn: Float32Array[];
  nLayer: number;
  nHead: number;
  ms: number;
}

export interface LensRow {
  /** Top 5 tokens when the residual stream at this depth is decoded directly. */
  top: { token: string; prob: number }[];
  /** Probability of the model's final top token at this depth. */
  final: number;
}

export interface LensReply {
  type: "lens";
  id: number;
  pos: number;
  finalToken: string;
  /** nLayer + 1 rows: the embeddings, then the output of each block. */
  rows: LensRow[];
}

export interface GenToken {
  type: "token";
  id: number;
  /** 0 = untouched model, 1 = with interventions. */
  stream: 0 | 1;
  /** Everything written so far on this stream (decoded together, so multi-token characters stay whole). */
  text: string;
}

export type Reply =
  | ({ type: "progress" } & Progress)
  | { type: "ready"; ms: number }
  | RunReply
  | LensReply
  | GenToken
  | { type: "done"; id: number; intervened: boolean; stopped: boolean }
  | { type: "error"; id?: number; message: string };
