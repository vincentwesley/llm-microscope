import { describe, expect, it } from "vitest";
import { hashWriter, type HashHost } from "../src/ui/hashwrite";

function fakeHost(cap = Infinity) {
  let t = 0;
  let hash = "";
  const timers: { at: number; fn: () => void }[] = [];
  const writes: string[] = [];
  const host: HashHost = {
    current: () => hash,
    replace: (h) => {
      if (writes.length >= cap) throw new DOMException("too many calls", "SecurityError");
      writes.push(h);
      hash = h;
    },
    now: () => t,
    later: (fn, ms) => timers.push({ at: t + ms, fn }),
  };
  const advance = (ms: number) => {
    t += ms;
    for (const tm of timers.splice(0).sort((a, b) => a.at - b.at)) {
      if (tm.at <= t) tm.fn();
      else timers.push(tm);
    }
  };
  return { host, writes, advance, hash: () => hash };
}

describe("hash writer", () => {
  it("writes the first change at once", () => {
    const f = fakeHost();
    hashWriter(f.host).set("#p=a");
    expect(f.writes).toEqual(["#p=a"]);
  });

  it("coalesces a burst (arrow keys held on the head grid) and lands the last state", () => {
    const f = fakeHost();
    const w = hashWriter(f.host, 350);
    for (let i = 0; i < 300; i++) {
      w.set(`#head=${i}`);
      f.advance(33); // ~30 key repeats a second for 10 s
    }
    f.advance(1000);
    expect(f.writes.length).toBeLessThan(40);
    expect(f.hash()).toBe("#head=299");
  });

  it("never throws when the browser refuses (Safari's cap) and keeps the latest state for the next write", () => {
    const f = fakeHost(1);
    const w = hashWriter(f.host, 0);
    w.set("#a");
    expect(() => w.set("#b")).not.toThrow();
    expect(f.hash()).toBe("#a");
  });

  it("skips writes that change nothing and flushes on demand", () => {
    const f = fakeHost();
    const w = hashWriter(f.host, 350);
    w.set("#a");
    w.set("#a");
    w.set("#b"); // waits for the gap
    expect(f.writes).toEqual(["#a"]);
    w.flush(); // e.g. Copy link
    expect(f.writes).toEqual(["#a", "#b"]);
  });
});
