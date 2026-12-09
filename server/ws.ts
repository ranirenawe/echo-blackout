/**
 * The game's WebSocket endpoint, /play. One socket per player:
 *   1. the browser connects (only from the game's own website),
 *   2. sends `hello` with its session token within 5 s,
 *   3. then queues, plays (inputs, picks, surrender) and receives snapshots.
 *
 * Every player has one entry here that points at their current socket. Rooms
 * and the matchmaker send through that entry, so when a second tab takes over
 * (the first is closed with 4002) the match simply carries on in the new tab.
 */
import { randomInt } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { WebSocketServer, type WebSocket } from 'ws';
import { parseClientMsg, type ServerMsg } from '../shared/net/protocol';
import { userForToken, type SessionUser } from './auth';
import type { Db } from './db';
import type { Clock } from './game/clock';
import { Matchmaker } from './game/matchmaker';
import { Room, type Seat, type SeatResult } from './game/room';
import { loadProfile } from './profiles';
import { grantRewards } from './rewards';

export const CLOSE = { auth: 4001, replaced: 4002, flood: 4008 } as const;
const HELLO_MS = 5000, MAX_INPUTS_PER_S = 90, MAX_PAYLOAD = 2048;

interface Player { user: SessionUser; ws: WebSocket; inputs: number; windowStart: number }

export interface GameServer {
  matchmaker: Matchmaker; rooms: Set<Room>;
  /** Drops every socket with 1012 ("restarting"): browsers reconnect and rejoin their seats. */
  disconnectAll(): void;
  close(): void;
}

export function attachGame(app: FastifyInstance, opts: { db: Db; allowedOrigin: string; clock: Clock }): GameServer {
  const { db, clock } = opts;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  const players = new Map<string, Player>();    // userId → current socket
  const roomOf = new Map<string, Room>();        // userId → room they have a seat in
  const rooms = new Set<Room>();

  const sendTo = (userId: string, m: ServerMsg) => {
    const p = players.get(userId);
    if (p && p.ws.readyState === p.ws.OPEN) p.ws.send(JSON.stringify(m));
  };

  const matchmaker = new Matchmaker({ clock, startRoom: (queue, seats) => startRoom(queue, seats) });

  function startRoom(queue: string, seats: Seat[]){
    const startedAt = new Date();
    const results: SeatResult[] = [];
    const room: Room = new Room({ queue, seed: randomInt(2 ** 31), clock,
      seats: seats.map(s => ({ ...s, send: m => sendTo(s.userId, m) })),
      onResult: r => { results.push(r); roomOf.delete(r.userId); void saveResult(r); },
      onClose: () => { rooms.delete(room); for (const s of seats) if (roomOf.get(s.userId) === room) roomOf.delete(s.userId); void saveMatch(room, startedAt, results); },
    });
    rooms.add(room);
    for (const s of seats) roomOf.set(s.userId, room);
  }

  async function saveResult(r: SeatResult){
    try {
      const out = await grantRewards(db, r.userId, r.rewards, r.queue);
      sendTo(r.userId, { t: 'end', rewards: r.rewards, levelsGained: out.levelsGained, profile: out.profile });
    } catch (e){ app.log.error({ err: e, userId: r.userId }, 'saving match rewards failed'); }
  }
  async function saveMatch(room: Room, startedAt: Date, results: SeatResult[]){
    try {
      await db.query('insert into matches (id, mode, started_at, ended_at, result) values ($1, $2, $3, now(), $4)',
        [room.id, room.g.queue, startedAt, JSON.stringify({ score: room.g.score, seats: results.map(r => ({ userId: r.userId, slot: r.slot, result: r.rewards.result })) })]);
    } catch (e){ app.log.error({ err: e, matchId: room.id }, 'saving match failed'); }
  }

  app.server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== '/play') return;   // not ours
    if (req.headers.origin !== opts.allowedOrigin){
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); socket.destroy(); return;
    }
    wss.handleUpgrade(req, socket, head, ws => onSocket(ws));
  });

  function onSocket(ws: WebSocket){
    let me: Player | null = null;
    const helloTimer = setTimeout(() => { if (!me) ws.close(CLOSE.auth, 'hello expected'); }, HELLO_MS);
    const err = (code: string) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ t: 'error', code } satisfies ServerMsg)); };

    // One message at a time per socket, so a message can't overtake one that is still waiting on the database.
    let chain = Promise.resolve();
    ws.on('message', (data, isBinary) => { chain = chain.then(() => handle(data, isBinary)); });
    /** After an await: is this socket still the player's live connection? */
    const live = () => ws.readyState === ws.OPEN && (!me || players.get(me.user.id) === me);

    async function handle(data: unknown, isBinary: boolean){
      try {
        const m = isBinary ? null : parseClientMsg(String(data));
        if (!m) return err('bad_message');
        if (!me){
          if (m.t !== 'hello') return err('hello_first');
          const user = await userForToken(db, m.token);
          if (ws.readyState !== ws.OPEN) return;   // closed while we were checking: don't touch the player's other tabs
          if (!user){ ws.close(CLOSE.auth, 'bad token'); return; }
          clearTimeout(helloTimer);
          const old = players.get(user.id);
          me = { user, ws, inputs: 0, windowStart: performance.now() };
          players.set(user.id, me);
          if (old && old.ws !== ws) old.ws.close(CLOSE.replaced, 'opened in another tab');
          ws.send(JSON.stringify({ t: 'welcome', user } satisfies ServerMsg));
          roomOf.get(user.id)?.reconnect(user.id, msg => sendTo(user.id, msg));
          return;
        }
        const uid = me.user.id, room = roomOf.get(uid);
        switch (m.t){
          case 'hello': return err('already_signed_in');
          case 'ping': ws.send(JSON.stringify({ t: 'pong', at: m.at } satisfies ServerMsg)); return;
          case 'queue': {
            if (room) return err('in_match');
            const profile = await loadProfile(db, uid);
            if (!live() || roomOf.has(uid)) return;   // closed, replaced, or matched meanwhile
            matchmaker.join({ userId: uid, name: me.user.name, profile, send: msg => sendTo(uid, msg) }, m.queue);
            return;
          }
          case 'cancel': matchmaker.leave(uid); return;
          case 'input': {
            const now = performance.now();
            if (now - me.windowStart >= 1000){ me.windowStart = now; me.inputs = 0; }
            if (++me.inputs > MAX_INPUTS_PER_S){ ws.close(CLOSE.flood, 'too many messages'); return; }
            room?.input(uid, m.seq, m.i); return;
          }
          case 'pick': room?.pick(uid, m.index); return;
          case 'surrender': room?.surrender(uid); return;
        }
      } catch (e){
        app.log.error({ err: e }, 'websocket message failed');
        err('server_error');
      }
    }

    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (!me || players.get(me.user.id) !== me) return;   // never signed in, or replaced by a newer tab
      players.delete(me.user.id);
      matchmaker.leave(me.user.id);
      roomOf.get(me.user.id)?.disconnect(me.user.id);
    });
    ws.on('error', () => { /* 'close' follows */ });
  }

  return {
    matchmaker, rooms,
    disconnectAll(){ for (const ws of wss.clients) ws.close(1012, 'server restarting'); },
    close(){
      matchmaker.stop();
      for (const r of [...rooms]) r.abort();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
