import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wakeServer } from '../client/net/wake';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const ok = () => new Response('{"ok":true}', { status: 200 });

describe('wakeServer', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('an awake server answers at once: no waking screen', async () => {
    const onSlow = vi.fn();
    const p = wakeServer('https://s', { fetch: async () => ok(), sleep, now: Date.now, onSlow });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBe(true);
    expect(onSlow).not.toHaveBeenCalled();
  });

  it('a sleeping server holds the request for a minute: shows the waking screen once, then succeeds', async () => {
    const onSlow = vi.fn();
    const p = wakeServer('https://s', { fetch: () => sleep(60_000).then(ok), sleep, now: Date.now, onSlow });
    await vi.advanceTimersByTimeAsync(3000);
    expect(onSlow).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await p).toBe(true);
    expect(onSlow).toHaveBeenCalledTimes(1);
  });

  it('a server that is down: keeps trying, then gives up after two minutes', async () => {
    const onSlow = vi.fn(), f = vi.fn(async () => { throw new TypeError('network'); });
    const p = wakeServer('https://s', { fetch: f as unknown as typeof fetch, sleep, now: Date.now, onSlow });
    let done = false; p.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(100_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await p).toBe(false);
    expect(f.mock.calls.length).toBeGreaterThan(10);
    expect(onSlow).toHaveBeenCalledTimes(1);
  });

  it('asks the health address', async () => {
    const f = vi.fn(async (_url: string) => ok());
    await wakeServer('https://s', { fetch: f as unknown as typeof fetch, sleep, now: Date.now, onSlow: () => {} });
    expect(f.mock.calls[0][0]).toBe('https://s/health');
  });
});
