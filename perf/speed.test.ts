// CPU speed of the forward pass on the real weights. Run with `npm run bench` (not part of `npm test`).
import { readFileSync } from "node:fs";
import { it } from "vitest";
import { run } from "../src/model/gpt2";
import { assemble, concatChunks, type Manifest } from "../src/model/weights";

const manifest: Manifest = JSON.parse(readFileSync("public/model/manifest.json", "utf8"));
const w = assemble(manifest, concatChunks(manifest, manifest.chunks.map((c) => new Uint8Array(readFileSync(`public/model/${c.file}`)))));
const ids14 = [2215, 5335, 290, 1757, 1816, 284, 262, 3650, 11, 1757, 2921, 257, 4144, 284];

function time(label: string, n: number, f: () => void): void {
  f(); // warm up the JIT
  const t0 = performance.now();
  for (let i = 0; i < n; i++) f();
  console.log(`${label}: ${((performance.now() - t0) / n).toFixed(0)} ms`);
}

it("speed", () => {
  time("14-token prompt", 5, () => void run(w, ids14));
  time("64-token prompt", 2, () => void run(w, Array.from({ length: 64 }, (_, i) => ids14[i % 14])));
  time("1 token", 10, () => void run(w, [464]));
}, 600_000);
