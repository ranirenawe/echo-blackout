import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, testApp } from './helpers';

let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { ctx = await testApp(); });
afterAll(async () => { await ctx.app.close(); await ctx.db.close(); });

describe('health and CORS', () => {
  it('answers /health after touching the database', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('counts the proxies in front of the server (to set TRUST_PROXY_HOPS)', async () => {
    const none = await ctx.app.inject({ method: 'GET', url: '/health/proxies' });
    expect(none.json()).toEqual({ forwarded: 0 });
    const two = await ctx.app.inject({ method: 'GET', url: '/health/proxies', headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } });
    expect(two.json()).toEqual({ forwarded: 2 });
  });

  it('allows the game origin', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/health', headers: { origin: ORIGIN } });
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
  });

  it('does not allow other origins', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('CORS preflight', () => {
  for (const method of ['PUT', 'PATCH']) it(`lets the game origin send ${method}`, async () => {
    const res = await ctx.app.inject({ method: 'OPTIONS', url: '/profile/settings',
      headers: { origin: ORIGIN, 'access-control-request-method': method, 'access-control-request-headers': 'authorization,content-type' } });
    expect(res.statusCode).toBeLessThan(300);
    expect(String(res.headers['access-control-allow-methods'])).toContain(method);
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('authorization');
  });
});
