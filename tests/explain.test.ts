import { describe, expect, it } from "vitest";
import { guessChange, guessLabel, headSummary, lensSummary, predictionSummary, progressText, sureness } from "../src/ui/explain";

describe("explain", () => {
  it("names the top guess and how sure the model is", () => {
    expect(sureness(0.6)).toBe("fairly sure");
    expect(sureness(0.3)).toBe("torn between a few words");
    expect(sureness(0.05)).toBe("very unsure");
    const top = [
      { token: " Mary", prob: 0.54, clean: 0.54 },
      { token: " John", prob: 0.1, clean: 0.1 },
    ];
    expect(predictionSummary(top, false)).toBe("The model's top guess is “·Mary” at 54%: it is fairly sure.");
    expect(predictionSummary([], false)).toBe("");
  });

  it("says what interventions changed at the top", () => {
    const moved = [
      { token: " them", prob: 0.2, clean: 0.05 },
      { token: " Mary", prob: 0.1, clean: 0.6 },
    ];
    expect(predictionSummary(moved, true)).toContain("Without your changes it would have picked “·Mary” (60%).");
    const kept = [
      { token: " Mary", prob: 0.4, clean: 0.6 },
      { token: " John", prob: 0.2, clean: 0.1 },
    ];
    expect(predictionSummary(kept, true)).toContain("didn't change the top guess (60% without them)");
  });

  it("labels guesses for screen readers", () => {
    expect(guessLabel({ token: " Mary", prob: 0.54, clean: 0.54 }, false)).toBe("Add “·Mary”, 54%");
    expect(guessLabel({ token: " Mary", prob: 0.2, clean: 0.6 }, true)).toBe("Add “·Mary”, 20%, down 40 points from 60%");
    expect(guessLabel({ token: "x", prob: 0.3, clean: 0.25 }, true)).toBe("Add “x”, 30%, up 5.0 points from 25%");
    expect(guessLabel({ token: "x", prob: 0.3, clean: 0.3 }, true)).toBe("Add “x”, 30%, unchanged by your changes");
    expect(guessChange({ token: "x", prob: 0.3, clean: 0.25 }, false)).toBe("");
    expect(guessChange({ token: "x", prob: 0.2, clean: 0.6 }, true)).toBe(", down 40 points from 60%");
  });

  it("describes where a head looks", () => {
    const tokens = ["When", " Mary", " and", " to"];
    expect(headSummary([0.1, 0.6, 0.1, 0.2], tokens, 3, 9, 9)).toBe("From “·to”, L9H9 looks mostly at “·Mary” (60% of its attention).");
    expect(headSummary([0.8, 0.1, 0.05, 0.05], tokens, 3, 0, 1)).toContain("park attention on the first token");
    expect(headSummary([0.1, 0.1, 0.1, 0.7], tokens, 3, 1, 2)).toContain("looks mostly at itself");
    expect(headSummary([1], tokens, 0, 1, 2)).toBe("From “When”, the first token, L1H2 can only look at itself.");
    // Later (masked) positions never count, even if the row holds junk there.
    expect(headSummary([0.3, 0.6, 0.1, 0.9], tokens, 2, 0, 0)).toContain("“·Mary” (60%");
  });

  it("finds the depth where the final guess takes the lead", () => {
    const tops = [" the", " the", " a", " Mary", " John", " Mary", " Mary"];
    expect(lensSummary(tops, " Mary")).toBe("“·Mary” takes the lead after layer 4 of 6 and keeps it to the end.");
    expect(lensSummary([" a", " b", " Mary"], " Mary")).toBe("“·Mary” only takes the lead after the last layer (L1).");
    expect(lensSummary([" Mary", " Mary"], " Mary")).toContain("from the very start");
    expect(lensSummary([" a"], " Mary")).toContain("never the top guess");
    expect(lensSummary([], " Mary")).toBe("");
  });

  it("writes download progress with a percentage", () => {
    const MB = 2 ** 20;
    expect(progressText(43 * MB, 129 * MB, false)).toBe("Downloading GPT-2 small: 43 of 129 MB (33%)");
    expect(progressText(129 * MB, 129 * MB, true)).toBe("Reading the saved model: 129 of 129 MB (100%)");
    expect(progressText(5, 0, false)).toContain("(0%)");
  });
});
