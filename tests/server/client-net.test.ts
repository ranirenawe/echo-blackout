import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Api, ApiError, type TokenStore } from '../../client/net/api';
import { GameSocket } from '../../client/net/socket';
import type { GameServer } from '../../server/ws';
import type { ServerMsg } from '../../shared/net/protocol';
import { ORIGIN, testApp } from './helpers';

let app: FastifyInstance, base: string, wsUrl: string, dbClose: () => Promise<void>;
beforeAll(async () => {
  const ctx = await testApp(); app = ctx.app; dbClose = () => ctx.db.close();
  await app.listen({ port: 0, host: '127.0.0.1' });
  const port = (app.server.address() as { port: number }).port;
  base = `http://127.0.0.1:${port}`; wsUrl = `ws://127.0.0.1:${port}/play`;
});
afterAll(async () => { await app.close(); await dbClose(); });

const memStore = (t: string | null = null): TokenStore & { t: string | null } => ({ t, get(){ return this.t; }, set(v){ this.t = v; } });
/** The browser sends Origin by itself; in Node we add it. */
class OriginWS extends WebSocket { constructor(url: string){ super(url, { origin: ORIGIN }); } }
const until = async (f: () => boolean, ms = 4000) => { const end = Date.now() + ms; while (!f()){ if (Date.now() > end) throw new Error('timed out'); await new Promise(r => setTimeout(r, 10)); } };

describe('Api', () => {
  it('creates a guest once and then reuses the stored token', async () => {
    const store = memStore(), api = new Api(base, store);
    const first = await api.ensureGuest();
    expect(store.t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const again = await new Api(base, store).ensureGuest();
    expect(again.user.id).toBe(first.user.id);
    expect(again.profile.level).toBe(1);
  });

  it('makes a new guest when the stored token no longer works', async () => {
    const store = memStore('y'.repeat(43)), api = new Api(base, store);
    const me = await api.ensureGuest();
    expect(me.user.name).toBeTruthy();
    expect(store.t).not.toBe('y'.repeat(43));
  });

  it('reports server refusals as ApiError codes', async () => {
    const api = new Api(base, memStore()); await api.ensureGuest();
    await expect(api.act('buy', 'silenced')).rejects.toMatchObject({ code: 'cannot' });
    await expect(api.rename('a b')).rejects.toBeInstanceOf(ApiError);
    const r = await api.settings({ vol: 0.4 });
    expect(r.profile.vol).toBe(0.4);
    expect((await api.rename('Rani_test')).user.name).toBe('Rani_test');
  });
});

describe('GameSocket', () => {
  it('signs in, measures ping, reconnects when dropped, and stops when replaced', async () => {
    const store = memStore(); await new Api(base, store).ensureGuest();
    const got: ServerMsg[] = [], states: string[] = [];
    const sock = new GameSocket(wsUrl, () => store.t, { WebSocketImpl: OriginWS, backoffMs: [50], pingMs: 100 });
    sock.on('*', m => got.push(m)); sock.onState(s => states.push(s));
    await until(() => got.some(m => m.t === 'welcome'));
    await until(() => Number.isFinite(sock.rtt));
    (app as unknown as { game: GameServer }).game.disconnectAll();
    await until(() => got.filter(m => m.t === 'welcome').length === 2);
    expect(states).toContain('reconnecting');
    expect(sock.state).toBe('open');
    const tab2 = new GameSocket(wsUrl, () => store.t, { WebSocketImpl: OriginWS });
    await until(() => sock.state === 'closed');
    expect(sock.closeCode).toBe(4002);
    tab2.close();
  });

  it('drops messages while not connected instead of throwing', () => {
    const sock = new GameSocket('ws://127.0.0.1:1/play', () => null, { WebSocketImpl: OriginWS, backoffMs: [10_000] });
    expect(sock.send({ t: 'cancel' })).toBe(false);
    sock.close();
  });
});
