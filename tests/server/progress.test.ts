import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Rewards } from '../../shared/sim/rewards';
import { xpNeed } from '../../shared/stats';
import { grantRewards } from '../../server/rewards';
import { testApp } from './helpers';

let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { ctx = await testApp(); });
afterAll(async () => { await ctx.app.close(); await ctx.db.close(); });

let ip = 0;
async function guest(coins = 0){
  const g = (await ctx.app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: `10.1.0.${++ip}` })).json() as { token: string; user: { id: string } };
  if (coins) await ctx.db.query('update profiles set coins = $2 where user_id = $1', [g.user.id, coins]);
  return g;
}
const headers = (token: string) => ({ authorization: `Bearer ${token}` });
const act = (token: string, payload: unknown) => ctx.app.inject({ method: 'POST', url: '/profile/action', headers: headers(token), payload: payload as object });
const me = async (token: string) => (await ctx.app.inject({ method: 'GET', url: '/me', headers: headers(token) })).json().profile;
const rewards = (o: Partial<Rewards>): Rewards => ({ result: 'win', xp: 0, coins: 0, gems: 0, rpDelta: 0, boostUsed: false, ...o });

describe('POST /profile/action', () => {
  it('needs a session', async () => {
    expect((await ctx.app.inject({ method: 'POST', url: '/profile/action', payload: { act: 'buy', id: 'smg' } })).statusCode).toBe(401);
  });

  it('refuses what you cannot afford', async () => {
    const g = await guest();
    const res = await act(g.token, { act: 'buy', id: 'silenced' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'cannot' });
  });

  it('buys and saves', async () => {
    const g = await guest(180);
    const res = await act(g.token, { act: 'buy', id: 'silenced' });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ coins: 0, gun: 'silenced' });
    expect(await me(g.token)).toMatchObject({ coins: 0, guns: ['pistol', 'silenced'], gun: 'silenced' });
  });

  it('rejects unknown ids and malformed bodies', async () => {
    const g = await guest(9999);
    expect((await act(g.token, { act: 'buy', id: 'nope' })).json()).toEqual({ error: 'unknown' });
    for (const body of [{ act: 'hack', id: 'x' }, { act: 'buy' }, { act: 'buy', id: 5 }, 'nonsense', null]){
      const res = await act(g.token, body);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: 'bad_request' });
    }
  });

  it('lets only one of two simultaneous purchases through when coins cover one', async () => {
    const g = await guest(200);
    const results = await Promise.all([act(g.token, { act: 'buy', id: 'silenced' }), act(g.token, { act: 'buyskill', id: 'phase' })]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 400]);
    const p = await me(g.token);
    expect(p.coins).toBeGreaterThanOrEqual(0);
    expect(p.coins === 20 || p.coins === 0).toBe(true);
  });

  it('never double-buys the same item from two tabs', async () => {
    const g = await guest(400);
    const results = await Promise.all([act(g.token, { act: 'buy', id: 'silenced' }), act(g.token, { act: 'buy', id: 'silenced' })]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 400]);
    expect(await me(g.token)).toMatchObject({ coins: 220, guns: ['pistol', 'silenced'] });
  });
});

describe('PUT /profile/settings', () => {
  const put = (token: string, payload: unknown) => ctx.app.inject({ method: 'PUT', url: '/profile/settings', headers: headers(token), payload: payload as object });

  it('saves valid settings', async () => {
    const g = await guest();
    const res = await put(g.token, { vol: 0.3, muted: true, queue: 'solo', cat: 'ranked' });
    expect(res.statusCode).toBe(200);
    expect(await me(g.token)).toMatchObject({ vol: 0.3, muted: true, queue: 'solo', cat: 'ranked' });
  });

  it('rejects anything out of range or unknown', async () => {
    const g = await guest();
    for (const body of [{ sens: 99 }, { vol: -1 }, { vol: 'loud' }, { shake: 1 }, { queue: 'nope' }, { cat: 'pro' }, { coins: 9999 }, {}, { constructor: 5 }, { toString: 'x' }, { hasOwnProperty: 'vol' }, { valueOf: {} }]){
      const res = await put(g.token, body);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: 'bad_request' });
    }
    expect((await me(g.token)).coins).toBe(0);
  });

  it('answers with only real profile fields', async () => {
    const g = await guest();
    const res = await put(g.token, { vol: 0.5 });
    expect(Object.keys(res.json().profile).sort()).toEqual(Object.keys(await me(g.token)).sort());
  });
});

describe('grantRewards', () => {
  it('adds XP with several level-ups, coins and rank points', async () => {
    const g = await guest();
    const out = await grantRewards(ctx.db, g.user.id, rewards({ xp: xpNeed(1) + xpNeed(2), coins: 35, rpDelta: 20 }), 'solo');
    expect(out).toMatchObject({ levelsGained: 2, gemsGained: 0 });
    expect(await me(g.token)).toMatchObject({ level: 3, sp: 2, coins: 35, rp: { solo: 20, duo: 0, squad: 0 } });
  });

  it('never takes rank points below zero', async () => {
    const g = await guest();
    await grantRewards(ctx.db, g.user.id, rewards({ result: 'loss', rpDelta: -15 }), 'duo');
    expect((await me(g.token)).rp.duo).toBe(0);
  });
});
