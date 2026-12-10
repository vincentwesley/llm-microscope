// Checks head-role scores on the real weights. Run with `npm run bench`.
import { readFileSync } from "node:fs";
import { encode } from "gpt-tokenizer/encoding/r50k_base";
import { it } from "vitest";
import { run } from "../src/model/gpt2";
import { assemble, concatChunks, type Manifest } from "../src/model/weights";
import { rankHeads, ROLES } from "../src/ui/heads";

const manifest: Manifest = JSON.parse(readFileSync("public/model/manifest.json", "utf8"));
const w = assemble(manifest, concatChunks(manifest, manifest.chunks.map((c) => new Uint8Array(readFileSync(`public/model/${c.file}`)))));

it("head roles", () => {
  for (const text of [
    "The quick brown fox jumps over the lazy dog. The quick brown fox jumps over the lazy",
    "When Mary and John went to the store, John gave a drink to",
  ]) {
    const ids = encode(text);
    const r = run(w, ids);
    const p = { attn: r.attn, T: ids.length, nLayer: 12, nHead: 12 };
    console.log(text);
    for (const { role } of ROLES)
      console.log(`  ${role}: ` + rankHeads(p, ids, role).slice(0, 6).map((s) => `L${s.layer}H${s.head} ${s.score.toFixed(2)}`).join(", "));
  }
});
