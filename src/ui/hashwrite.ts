// Writes the shareable #fragment without hitting the browsers' history.replaceState cap. Pure, so it is unit-tested.

/** Safari throws a SecurityError after 100 replaceState calls in 30 s; other browsers drop calls. */
const HASH_WRITE_GAP_MS = 350;

export interface HashHost {
  current(): string;
  replace(hash: string): void;
  now(): number;
  later(fn: () => void, ms: number): unknown;
}

/**
 * The first write after a quiet spell goes out at once, later ones at most every `gap`, and the last one always lands.
 * Walking the head grid with the arrow keys redraws (and used to rewrite the address) on every key repeat, so Safari
 * hit the cap, threw inside redraw and the grid stopped following the keys.
 */
export function hashWriter(host: HashHost, gap = HASH_WRITE_GAP_MS) {
  let pending: string | null = null;
  let timer = false;
  let last = -Infinity;
  const flush = (): void => {
    timer = false;
    if (pending === null) return;
    const h = pending;
    pending = null;
    last = host.now();
    if (h === host.current()) return;
    try {
      host.replace(h);
    } catch {
      /* still capped: the next write carries the whole state */
    }
  };
  return {
    set(hash: string): void {
      if (pending === null && hash === host.current()) return;
      pending = hash;
      if (timer) return;
      const wait = last + gap - host.now();
      if (wait <= 0) flush();
      else {
        timer = true;
        host.later(flush, wait);
      }
    },
    /** Writes anything still waiting (before copying the link or leaving the page). */
    flush,
  };
}
