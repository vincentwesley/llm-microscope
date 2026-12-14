// Everything this page keeps in localStorage. Key names never change, so saved settings survive updates.
import type { Theme } from "../theme";

export const KEYS = {
  /** "light" or "dark". Written since the first version. */
  theme: "theme",
  /** The model build the user agreed to download, for browsers without the Cache API. */
  consent: "model-download-ok",
  /** "closed" once the user folds away "How it works". */
  intro: "llmm.intro",
} as const;

type Store = Pick<Storage, "getItem" | "setItem">;

/** localStorage, or null when the browser blocks it (private mode, strict settings). */
export function browserStorage(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function get(s: Store | null, k: string): string | null {
  try {
    return s?.getItem(k) ?? null;
  } catch {
    return null;
  }
}

function set(s: Store | null, k: string, v: string): void {
  try {
    s?.setItem(k, v);
  } catch {
    /* blocked or full: the setting just won't persist */
  }
}

export const readTheme = (s = browserStorage()): Theme => (get(s, KEYS.theme) === "light" ? "light" : "dark");
export const writeTheme = (t: Theme, s = browserStorage()) => set(s, KEYS.theme, t);
export const readConsent = (s = browserStorage()): string | null => get(s, KEYS.consent);
export const writeConsent = (v: string, s = browserStorage()) => set(s, KEYS.consent, v);
export const readIntroOpen = (s = browserStorage()): boolean => get(s, KEYS.intro) !== "closed";
export const writeIntroOpen = (open: boolean, s = browserStorage()) => set(s, KEYS.intro, open ? "open" : "closed");
