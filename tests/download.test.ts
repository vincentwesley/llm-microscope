import { describe, expect, it } from "vitest";
import { consentKey, mb, needsConsent, noticeText, planDownload } from "../src/ui/download";

const MiB = 2 ** 20;
const chunks = [
  { file: "a.bin", length: 100 * MiB },
  { file: "b.bin", length: 29 * MiB },
];

describe("download notice", () => {
  it("sums the whole model and what's missing", () => {
    expect(planDownload(chunks, () => false)).toEqual({ total: 129 * MiB, missing: 129 * MiB });
    expect(planDownload(chunks, (f) => f === "a.bin")).toEqual({ total: 129 * MiB, missing: 29 * MiB });
    expect(planDownload(chunks, () => true)).toEqual({ total: 129 * MiB, missing: 0 });
    expect(planDownload([], () => false)).toEqual({ total: 0, missing: 0 });
  });

  it("never asks when everything is cached", () => {
    const plan = { total: 129 * MiB, missing: 0 };
    expect(needsConsent(plan, true, false)).toBe(false);
    expect(needsConsent(plan, false, false)).toBe(false);
  });

  it("asks before any download while the cache works, even after an earlier yes", () => {
    const plan = { total: 129 * MiB, missing: 29 * MiB };
    expect(needsConsent(plan, true, false)).toBe(true);
    expect(needsConsent(plan, true, true)).toBe(true);
  });

  it("without a cache, asks once per model build", () => {
    const plan = { total: 129 * MiB, missing: 129 * MiB };
    expect(needsConsent(plan, false, false)).toBe(true);
    expect(needsConsent(plan, false, true)).toBe(false);
  });

  it("keys consent to the chunk hashes", () => {
    expect(consentKey([{ sha256: "9bb7356d98e36290" }, { sha256: "dfe3cb2823a8c038" }])).toBe("9bb7356d98e3.dfe3cb2823a8");
  });

  it("formats sizes", () => {
    expect(mb(134883888)).toBe("129");
    expect(mb(1000)).toBe("<1");
    expect(mb(0)).toBe("0");
  });

  it("says the size and whether it is kept", () => {
    expect(noticeText({ total: 129 * MiB, missing: 129 * MiB }, true)).toBe(
      "GPT-2 small runs on your device. It is a 129 MB download. It is saved in this browser, so later visits load it without downloading again.",
    );
    expect(noticeText({ total: 129 * MiB, missing: 29 * MiB }, true)).toContain("29 MB left to download (100 of 129 MB already saved here).");
    expect(noticeText({ total: 129 * MiB, missing: 129 * MiB }, false)).toContain("downloads again on every visit");
  });
});
