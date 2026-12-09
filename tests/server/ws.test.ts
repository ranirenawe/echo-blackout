import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMsg } from '../../shared/net/protocol';
import { ORIGIN, testApp } from './helpers';

let app: FastifyInstance, url: string, ip = 0;
const cleanup: (() => Promise<void>)[] = [];
beforeAll(async () => {
  const ctx = await testApp(); app = ctx.app;
  await app.listen({ port: 0, host: '127.0.0.1' });
  const addr = app.server.address() as { port: number };
  url = `ws://127.0.0.1:${addr.port}/play`;
  cleanup.push(async () => { await app.close(); await ctx.db.close(); });
});
afterAll(async () => { for (const f of cleanup) await f(); });

async function guestToken(){
  const res = await app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: `10.2.0.${++ip}` });
  return res.json().token as string;
}

/** A client that records everything it receives. */
function client(origin = ORIGIN){
  const ws = new WebSocket(url, { origin });
  const got: ServerMsg[] = [];
  let closeCode: number | null = null;
  ws.on('message', d => got.push(JSON.parse(String(d))));
  ws.on('close', code => { closeCode = code; });
  const opened = new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej); ws.once('unexpected-response', (_r, resp) => rej(new Error('HTTP ' + resp.statusCode))); });
  const send = (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  const waitFor = async (pred: (m: ServerMsg) => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end){ const m = got.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 10)); }
    throw new Error('timed out; got ' + got.map(m => m.t).join(','));
  };
  const closed = async (ms = 3000) => { const end = Date.now() + ms; while (closeCode === null && Date.now() < end) await new Promise(r => setTimeout(r, 10)); return closeCode; };
  return { ws, got, opened, send, waitFor, closed };
}
async function signedIn(){
  const c = client(); await c.opened;
  const token = await guestToken();
  c.send({ t: 'hello', token });
  await c.waitFor(m => m.t === 'welcome');
  return Object.assign(c, { token });
}

describe('WebSocket /play', () => {
  it('refuses other websites', async () => {
    await expect(client('https://evil.example').opened).rejects.toThrow('403');
  });

  it('closes a socket that never says hello', async () => {
    const c = client(); await c.opened;
    expect(await c.closed(7000)).toBe(4001);
  }, 10_000);

  it('closes a socket with a bad token', async () => {
    const c = client(); await c.opened;
    c.send({ t: 'hello', token: 'x'.repeat(43) });
    expect(await c.closed()).toBe(4001);
  });

  it('matches two players and streams snapshots to both', async () => {
    const a = await signedIn(), b = await signedIn();
    a.send({ t: 'queue', queue: 'blackout' }); b.send({ t: 'queue', queue: 'blackout' });
    const sa = await a.waitFor(m => m.t === 'start') as Extract<ServerMsg, { t: 'start' }>;
    const sb = await b.waitFor(m => m.t === 'start') as Extract<ServerMsg, { t: 'start' }>;
    expect(sa.match.id).toBe(sb.match.id);
    expect(new Set([sa.match.team, sb.match.team])).toEqual(new Set([0, 1]));
    await a.waitFor(m => m.t === 'snap'); await b.waitFor(m => m.t === 'snap');
    a.ws.close(); b.ws.close();
  });

  it('answers garbage with an error but stays open, and answers ping', async () => {
    const c = await signedIn();
    c.send('{not json'); c.send({ t: 'nope' });
    await c.waitFor(m => m.t === 'error');
    c.send({ t: 'ping', at: 42 });
    expect(await c.waitFor(m => m.t === 'pong')).toEqual({ t: 'pong', at: 42 });
    c.ws.close();
  });

  it('lets a second tab take over: the first is closed with 4002', async () => {
    const a = await signedIn();
    a.send({ t: 'queue', queue: 'arena' });
    await a.waitFor(m => m.t === 'queued');
    const b = client(); await b.opened;
    b.send({ t: 'hello', token: a.token });
    await b.waitFor(m => m.t === 'welcome');
    expect(await a.closed()).toBe(4002);
    b.ws.close();
  });

  it('a double Find match cannot seat one account in two matches', async () => {
    const x = await signedIn(), a = await signedIn(), y = await signedIn();
    x.send({ t: 'queue', queue: 'blackout' }); await x.waitFor(m => m.t === 'queued');
    a.send({ t: 'queue', queue: 'blackout' }); a.send({ t: 'queue', queue: 'blackout' });
    await a.waitFor(m => m.t === 'start');
    await new Promise(r => setTimeout(r, 200));
    y.send({ t: 'queue', queue: 'blackout' });
    await new Promise(r => setTimeout(r, 300));
    expect(a.got.filter(m => m.t === 'start')).toHaveLength(1);
    expect(y.got.some(m => m.t === 'start')).toBe(false);
    for (const c of [x, a, y]) c.ws.close();
  });

  it('queue then cancel right away leaves you out of matches', async () => {
    const a = await signedIn(), b = await signedIn();
    a.send({ t: 'queue', queue: 'blackout' }); a.send({ t: 'cancel' });
    await new Promise(r => setTimeout(r, 200));
    b.send({ t: 'queue', queue: 'blackout' });
    await new Promise(r => setTimeout(r, 300));
    expect(b.got.some(m => m.t === 'start')).toBe(false);
    a.ws.close(); b.ws.close();
  });

  it('queue then closing the tab right away leaves no ghost in the queue', async () => {
    const a = await signedIn(), b = await signedIn();
    a.send({ t: 'queue', queue: 'blackout' }); a.ws.close();
    await new Promise(r => setTimeout(r, 200));
    b.send({ t: 'queue', queue: 'blackout' });
    await new Promise(r => setTimeout(r, 300));
    expect(b.got.some(m => m.t === 'start')).toBe(false);
    b.ws.close();
  });

  it('a tab that closes while signing in does not kick your open tab', async () => {
    const a = await signedIn();
    const quick = client(); await quick.opened;
    quick.send({ t: 'hello', token: a.token }); quick.ws.close();
    await new Promise(r => setTimeout(r, 300));
    expect(a.ws.readyState).toBe(WebSocket.OPEN);
    a.ws.close();
  });

  it('closes a socket that floods inputs', async () => {
    const c = await signedIn();
    const input = { mx: 0, my: 0, aim: 0, shoot: false, light: true, skill: false };
    for (let i = 0; i < 200; i++) c.send({ t: 'input', seq: i, i: input });
    expect(await c.closed()).toBe(4008);
  });
});
