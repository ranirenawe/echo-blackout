/**
 * The free server sleeps after 15 minutes without players and takes about a minute
 * to wake. This asks /health until it answers, and says when it is taking a while
 * so the menu can show "Waking up the server".
 */
export interface WakeOptions {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Called once if the server hasn't answered after `slowAfterMs`. */
  onSlow: () => void;
  slowAfterMs?: number;
  giveUpAfterMs?: number;
}

/** True once the server answers; false if it still hasn't after `giveUpAfterMs` (2 minutes). */
export async function wakeServer(base: string, o: WakeOptions): Promise<boolean> {
  const slowAfter = o.slowAfterMs ?? 2500, giveUp = o.giveUpAfterMs ?? 120_000;
  const start = o.now();
  let done = false;
  o.sleep(slowAfter).then(() => { if (!done) o.onSlow(); });
  while (o.now() - start < giveUp){
    try {
      const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(70_000) : undefined;
      const r = await o.fetch(base + '/health', { signal: timeout });
      if (r.ok){ done = true; return true; }
    } catch { /* not up yet */ }
    await o.sleep(3000);
  }
  done = true;
  return false;
}
