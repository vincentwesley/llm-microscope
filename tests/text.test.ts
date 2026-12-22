import { describe, expect, it } from "vitest";
import { END_OF_TEXT } from "../src/model/gpt2";
import { tokenLabels, toIds, toText } from "../src/worker/text";

describe("worker text", () => {
  it("reads <|endoftext|> in a prompt as GPT-2's own token instead of throwing", () => {
    const ids = toIds("The end.<|endoftext|>Once upon a time");
    expect(ids).toContain(END_OF_TEXT);
    expect(toText(ids)).toBe("The end.<|endoftext|>Once upon a time");
  });

  it("keeps characters that span several tokens whole when decoding together", () => {
    for (const s of ["日本の首都は東京です", "café 🙂 naïve", "Ünïcödé — “quotes”"]) {
      const ids = toIds(s);
      expect(toText(ids)).toBe(s);
    }
    // One token at a time splits them, which is why the prompt box and links use toText.
    const ja = toIds("日本");
    expect(tokenLabels(ja).join("")).toContain("\uFFFD");
    expect(toText(ja)).toBe("日本");
  });

  it("decodes a prompt plus a picked token the way the prompt box needs it", () => {
    const ids = toIds("日本");
    // Picking the pieces of "語" one by one: the text is whole once the last piece is in.
    const go = toIds("日本語").slice(ids.length);
    expect(go.length).toBeGreaterThan(1);
    expect(toText([...ids, go[0]])).toContain("\uFFFD");
    expect(toText([...ids, ...go])).toBe("日本語");
  });
});
