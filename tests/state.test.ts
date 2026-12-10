import { describe, expect, it } from "vitest";
import { fromHash, toHash, type PageState } from "../src/ui/state";

const full: PageState = {
  prompt: "When Mary & John #went to=the store, 100% sure",
  ablate: ["9:6", "10:0"],
  steer: { plus: "Love", minus: "Hate", layer: 6, alpha: -2.5 },
  layer: 5,
  head: 1,
};

describe("link state", () => {
  it("round-trips everything, including awkward characters", () => {
    expect(fromHash(toHash(full))).toEqual(full);
  });

  it("leaves steering out when it is off", () => {
    const h = toHash({ ...full, steer: { ...full.steer!, alpha: 0 }, ablate: [] });
    expect(h).not.toContain("to=");
    expect(fromHash(h)).toEqual({ prompt: full.prompt, ablate: [], layer: 5, head: 1 });
  });

  it("needs a prompt", () => {
    expect(fromHash("")).toBeNull();
    expect(fromHash("#head=1.1")).toBeNull();
    expect(fromHash("#p=%20%20")).toBeNull();
  });

  it("drops malformed or out-of-range parts and keeps the rest", () => {
    const s = fromHash("#p=hi&off=9.6,12.0,x,3.-1,9.6,1.11&to=a&from=b&at=99&x=3&head=4.12");
    expect(s).toEqual({ prompt: "hi", ablate: ["9:6", "1:11"] });
    expect(fromHash("#p=hi&to=a&from=b&at=2&x=0.3")?.steer).toBeUndefined();
    expect(fromHash("#p=hi&to=a&from=b&at=2&x=Infinity")?.steer).toBeUndefined();
    expect(() => fromHash("#p=%E0%A4%A&off=%")).not.toThrow(); // bad escapes
  });

  it("caps lengths", () => {
    expect(fromHash("#p=" + "a".repeat(5000))!.prompt).toHaveLength(600);
  });
});
