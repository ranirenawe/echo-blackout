import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { manualClock } from '../../server/game/clock';
import type { Db } from '../../server/db';
import type { ServerMsg } from '../../shared/net/protocol';
import { ORIGIN, testApp } from './helpers';

// A whole online match through real sockets, with game time on a manual clock so it runs in seconds.
const clock = manualClock();
let app: FastifyInstance, db: Db, url: string, ip = 0;
beforeAll(async () => {
  ({ app, db } = await testApp({ clock }));
  await app.listen({ port: 0, host: '127.0.0.1' });
  url = `ws://127.0.0.1:${(app.server.address() as { port: number }).port}/play`;
});
afterAll(async () => { await app.close(); await db.close(); });

const settle = () => new Promise(r => setTimeout(r, 5));

async function player(){
  const { token, user } = (await app.inject({ method: 'POST', url: '/auth/guest', remoteAddress: `10.3.0.${++ip}` })).json();
  const ws = new WebSocket(url, { origin: ORIGIN }), got: ServerMsg[] = [];
  ws.on('message', d => got.push(JSON.parse(String(d))));
  await new Promise(r => ws.once('open', r));
  ws.send(JSON.stringify({ t: 'hello', token }));
  while (!got.some(m => m.t === 'welcome')) await settle();
  let seq = 0;
  const randomInput = () => ws.send(JSON.stringify({ t: 'input', seq: seq++, i: {
    mx: Math.random() * 2 - 1, my: Math.random() * 2 - 1, aim: Math.random() * 6 - 3, shoot: Math.random() < 0.3, light: true, skill: Math.random() < 0.02 } }));
  const me = async () => (await app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${token}` } })).json().profile;
  return { ws, got, user, randomInput, me, end: () => got.find(m => m.t === 'end') as Extract<ServerMsg, { t: 'end' }> | undefined };
}

/** Advances game time in 1 s steps (players send inputs and pick cards) until `done` or 20 game minutes. */
async function playUntil(players: Awaited<ReturnType<typeof player>>[], done: () => boolean){
  for (let s = 0; s < 1200 && !done(); s++){
    for (const p of players) if (p.ws.readyState === p.ws.OPEN){
      p.randomInput();
      if (p.got.some(m => m.t === 'pick')) p.ws.send(JSON.stringify({ t: 'pick', index: 0 }));
    }
    await settle();
    clock.advance(1000);
    await settle();
  }
  for (let i = 0; i < 100 && !done(); i++) await settle();   // let the reward writes finish
}

describe('a full online match', () => {
  it('goes from queue to saved rewards for both players', async () => {
    const a = await player(), b = await player();
    a.ws.send(JSON.stringify({ t: 'queue', queue: 'blackout' })); b.ws.send(JSON.stringify({ t: 'queue', queue: 'blackout' }));
    await playUntil([a, b], () => !!a.end() && !!b.end());
    const ea = a.end()!, eb = b.end()!;
    expect(ea).toBeDefined(); expect(eb).toBeDefined();
    expect([ea.rewards.result, eb.rewards.result].filter(r => r === 'win').length).toBeLessThanOrEqual(1);
    if (ea.rewards.result === 'win') expect(eb.rewards.result).toBe('loss');
    for (const p of [a, b]){
      const prof = await p.me();
      expect(prof.xp + prof.level * 1000).toBeGreaterThan(1000);   // XP (or a level) was gained
      expect(prof.coins).toBe(p.end()!.profile.coins);
    }
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from matches');
    expect(rows[0].n).toBe(1);
    a.ws.close(); b.ws.close();
  }, 60_000);

  it('finishes and saves rewards even when one player disconnects', async () => {
    const a = await player(), b = await player();
    a.ws.send(JSON.stringify({ t: 'queue', queue: 'blackout' })); b.ws.send(JSON.stringify({ t: 'queue', queue: 'blackout' }));
    await playUntil([a, b], () => a.got.some(m => m.t === 'snap'));
    b.ws.close();
    await playUntil([a], () => !!a.end());
    expect(a.end()).toBeDefined();
    for (let i = 0; i < 100 && (await b.me()).xp === 0 && (await b.me()).level === 1; i++) await settle();
    const pb = await b.me();
    expect(pb.xp + pb.level * 1000).toBeGreaterThan(1000);   // the leaver's casual result was saved too
    a.ws.close();
  }, 60_000);
});
