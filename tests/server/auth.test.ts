import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProfile } from '../../shared/progress';
import { testApp } from './helpers';

let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { ctx = await testApp(); });
afterAll(async () => { await ctx.app.close(); await ctx.db.close(); });

let ip = 0;
/** Each guest from a different address, so the rate limit doesn't interfere. */
async function guest(){
  const res = await ctx.app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: `10.0.0.${++ip}` });
  expect(res.statusCode).toBe(201);
  return res.json() as { token: string; user: { id: string; name: string } };
}
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('guest accounts', () => {
  it('creates a guest whose token opens /me with a fresh profile', async () => {
    const g = await guest();
    expect(g.user.name).toMatch(/^[A-Z][a-z]+\d{4}$/);
    expect(g.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const me = await ctx.app.inject({ method: 'GET', url: '/me', headers: auth(g.token) });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ user: g.user, profile: newProfile() });
  });

  it('stores only a hash of the token', async () => {
    const g = await guest();
    const { rows } = await ctx.db.query<{ token_hash: string }>('select token_hash from sessions where user_id = $1', [g.user.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].token_hash).not.toContain(g.token);
  });

  it('answers 401 to missing or bad credentials', async () => {
    for (const headers of [{}, { authorization: 'Bearer junk' }, { authorization: 'Basic eDp5' }, { authorization: 'Bearer ' }]){
      const res = await ctx.app.inject({ method: 'GET', url: '/me', headers });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('logs out', async () => {
    const g = await guest();
    expect((await ctx.app.inject({ method: 'POST', url: '/auth/logout', headers: auth(g.token) })).statusCode).toBe(204);
    expect((await ctx.app.inject({ method: 'GET', url: '/me', headers: auth(g.token) })).statusCode).toBe(401);
  });

  it('rate-limits guest creation per address', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await ctx.app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: '10.9.9.9' })).statusCode);
    expect(codes.slice(0, 10).every(c => c === 201)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it('cannot dodge the limit by faking X-Forwarded-For', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await ctx.app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: '10.8.8.8',
      headers: { 'x-forwarded-for': `203.0.113.${i}` } })).statusCode);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('display names', () => {
  const rename = (token: string, name: unknown) => ctx.app.inject({ method: 'PATCH', url: '/me/name', headers: auth(token), payload: { name } });

  it('renames', async () => {
    const g = await guest();
    const res = await rename(g.token, 'Rani_99');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: { id: g.user.id, name: 'Rani_99' } });
  });

  it('rejects bad names', async () => {
    const g = await guest();
    for (const name of ['ab', 'has space', 'x'.repeat(17), 'émoji', 42, null]){
      const res = await rename(g.token, name);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: 'bad_name' });
    }
  });

  it('refuses rude names, also spelled with digits', async () => {
    const g = await guest();
    for (const name of ['shit_lord', 'Fuck99', 'B1tch', 'n4zi_x', 'ASSHOLE']){
      const res = await rename(g.token, name);
      expect(res.statusCode, name).toBe(400);
      expect(res.json()).toEqual({ error: 'bad_name' });
    }
    expect((await rename(g.token, 'Classic_7')).statusCode).toBe(200);   // "ass" inside a normal word is fine
  });

  it('refuses a name someone else has, in any letter case', async () => {
    const a = await guest(), b = await guest();
    expect((await rename(a.token, 'Shadow')).statusCode).toBe(200);
    const res = await rename(b.token, 'sHaDoW');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'name_taken' });
  });
});
