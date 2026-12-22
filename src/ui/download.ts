// Decides whether to ask before the first model download, and what to say. Pure, so it is unit-tested.

export interface ChunkRef {
  file: string;
  length: number;
}

export interface DownloadPlan {
  /** Size of every model chunk together, in bytes. */
  total: number;
  /** Bytes that are not in this browser's cache yet. */
  missing: number;
}

/** Adds up the chunks that `isCached` doesn't already have. */
export function planDownload(chunks: readonly ChunkRef[], isCached: (file: string) => boolean): DownloadPlan {
  let total = 0;
  let missing = 0;
  for (const c of chunks) {
    total += c.length;
    if (!isCached(c.file)) missing += c.length;
  }
  return { total, missing };
}

/**
 * Ask first whenever anything has to be downloaded. The one exception: a browser without the Cache API
 * (private mode, blocked storage) downloads every visit, so once the user has said yes for this model
 * we don't ask again there.
 */
export function needsConsent(plan: DownloadPlan, cacheAvailable: boolean, remembered: boolean): boolean {
  if (plan.missing === 0) return false;
  return cacheAvailable || !remembered;
}

/** Identifies one build of the model, so a yes for an old build doesn't carry over to a new one. */
export function consentKey(chunks: readonly { sha256: string }[]): string {
  return chunks.map((c) => c.sha256.slice(0, 12)).join(".");
}

/** Whole megabytes (MiB, as the progress text uses), never "0 MB" for a nonzero size. */
export function mb(bytes: number): string {
  const n = Math.round(bytes / 2 ** 20);
  return bytes > 0 && n === 0 ? "<1" : String(n);
}

export function noticeText(plan: DownloadPlan, cacheAvailable: boolean): string {
  const keep = cacheAvailable ? "It is saved in this browser, so later visits load it without downloading again." : "This browser can't save it, so it downloads again on every visit.";
  const size =
    plan.missing < plan.total
      ? `${mb(plan.missing)} MB left to download (${mb(plan.total - plan.missing)} of ${mb(plan.total)} MB already saved here).`
      : `It is a ${mb(plan.total)} MB download.`;
  return `GPT-2 small runs on your device. ${size} ${keep}`;
}
