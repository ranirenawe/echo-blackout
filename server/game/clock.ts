/**
 * Time for rooms and queues, passed in so tests can run a whole match in
 * milliseconds with a manual clock instead of waiting minutes.
 */
export interface Clock {
  now(): number;
  /** Calls fn every `ms`; returns a function that stops it. */
  every(ms: number, fn: () => void): () => void;
  /** Calls fn once after `ms`; returns a function that cancels it. */
  after(ms: number, fn: () => void): () => void;
}

export const realClock: Clock = {
  now: () => performance.now(),
  every: (ms, fn) => { const h = setInterval(fn, ms); return () => clearInterval(h); },
  after: (ms, fn) => { const h = setTimeout(fn, ms); return () => clearTimeout(h); },
};

export interface ManualClock extends Clock { advance(ms: number): void }

/** A clock that only moves when advance() is called; timers fire in time order. */
export function manualClock(): ManualClock {
  let now = 0, seq = 0;
  interface Timer { at: number; seq: number; every?: number; fn: () => void; live: boolean }
  const timers: Timer[] = [];
  const add = (t: Omit<Timer, 'seq' | 'live'>) => { const x = { ...t, seq: seq++, live: true }; timers.push(x); return () => { x.live = false; }; };
  return {
    now: () => now,
    every: (ms, fn) => add({ at: now + ms, every: ms, fn }),
    after: (ms, fn) => add({ at: now + ms, fn }),
    advance(ms){
      const end = now + ms;
      for (;;){
        let next: Timer | undefined;
        for (const t of timers) if (t.live && t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.seq < next.seq))) next = t;
        if (!next) break;
        now = next.at;
        if (next.every){ next.at += next.every; next.seq = seq++; } else next.live = false;
        next.fn();
      }
      for (let i = timers.length - 1; i >= 0; i--) if (!timers[i].live) timers.splice(i, 1);
      now = end;
    },
  };
}
