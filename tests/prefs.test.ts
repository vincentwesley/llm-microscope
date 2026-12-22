import { describe, expect, it } from "vitest";
import { KEYS, readConsent, readIntroOpen, readTheme, writeConsent, writeIntroOpen, writeTheme } from "../src/ui/prefs";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

describe("saved settings", () => {
  it("keeps the key names older versions wrote", () => {
    expect(KEYS.theme).toBe("theme");
    expect(KEYS.consent).toBe("model-download-ok");
    const s = memory({ theme: "light", "model-download-ok": "abc.def" });
    expect(readTheme(s)).toBe("light");
    expect(readConsent(s)).toBe("abc.def");
  });

  it("writes new settings without touching existing ones", () => {
    const s = memory({ theme: "light", "model-download-ok": "abc.def", other: "x" });
    expect(readIntroOpen(s)).toBe(true);
    writeIntroOpen(false, s);
    expect(readIntroOpen(s)).toBe(false);
    expect(s.m.get("llmm.intro")).toBe("closed");
    expect(Object.fromEntries(s.m)).toMatchObject({ theme: "light", "model-download-ok": "abc.def", other: "x" });
    writeTheme("dark", s);
    writeConsent("new", s);
    expect(readTheme(s)).toBe("dark");
    expect(s.m.get("model-download-ok")).toBe("new");
  });

  it("falls back to defaults when storage is blocked or throws", () => {
    expect(readTheme(null)).toBe("dark");
    expect(readIntroOpen(null)).toBe(true);
    expect(readConsent(null)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readTheme(broken)).toBe("dark");
    expect(() => writeTheme("light", broken)).not.toThrow();
    expect(() => writeIntroOpen(false, broken)).not.toThrow();
    expect(readTheme(memory({ theme: "purple" }))).toBe("dark");
  });
});
