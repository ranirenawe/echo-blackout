/**
 * Every message between the browser and the game server, as JSON over one WebSocket.
 * The server never trusts a client message: parseClientMsg checks the shape and
 * types of everything and returns null for anything else.
 */
import type { SimEvent } from '../events';
import type { Rewards } from '../sim/rewards';
import type { GameState, Input, Look, Profile, Stats } from '../types';

// ---------- client → server ----------
export type ClientMsg =
  | { t: 'hello'; token: string }          // first message: who you are
  | { t: 'queue'; queue: string }          // Find match
  | { t: 'cancel' }                        // leave the queue
  | { t: 'input'; seq: number; i: Input }  // this tick's controls; seq counts up
  | { t: 'pick'; index: number }           // upgrade card 0..2
  | { t: 'surrender' }
  | { t: 'ping'; at: number };

// ---------- server → client ----------
export interface MatchInfo {
  id: string; queue: string; mode: string;
  /** Your slot and team. */
  slot: number; team: number;
  slots: { name: string; team: number; look: Look | null; trail: string }[];
  tps: number;
}
/** An actor as a player sees it. Timers and effects that are 0 are left out (read them as 0). */
export interface NetActor {
  id: number; slot: number; team: number; x: number; y: number; ang: number;
  hp: number; maxHp: number; alive: boolean; light: boolean; walk: number;
  flash?: number; shield?: number; phaseT?: number; hitT?: number;
  fx?: { flare?: number; multi?: number; speed?: number; cloak?: number };
  isEcho?: boolean; isDecoy?: boolean; num?: number; frozen?: boolean;
  /** Enough of the loadout to draw the gun and the flashlight cone. */
  gun: string; range: number; half: number; nv: number;
  // only for yourself (prediction and HUD):
  cd?: number; charges?: number; skill?: string;
  stats?: Stats; dashT?: number; dx?: number; dy?: number; stepAcc?: number;
}
export interface NetBullet { x: number; y: number; vx: number; vy: number; team: number }
export interface NetSnapshot {
  tick: number; state: GameState; loop: number; score: number[];
  /** The last input seq the server applied for you (for client prediction); -1 before the first. */
  ack: number;
  me: NetActor | null; actors: NetActor[]; bullets: NetBullet[];
  drops: { x: number; y: number; id: string }[];
  barriers: { x: number; y: number; w: number; h: number; t: number; team: number }[];
  zones: { x: number; y: number; r: number; t: number }[];
  /** What happened since the previous snapshot, as far as your team can tell. */
  events: SimEvent[];
  // For the HUD:
  sudden: boolean;
  /** During the kill-cam: who killed whom (actor ids). Otherwise null. */
  kill: { killer: number; victim: number } | null;
  /** Your upgrades this match. */
  owned: string[];
  /** The current character's actor id for every slot (server order), so a kill by someone you never saw still has a name. */
  chars: number[];
  /** Echoes per team. */
  echoes: number[];
  /** Ticks left of the rewind effect, and of STASIS per team. */
  rewindT: number; frozen: number[];
}
export interface UpgradeCard { id: string; name: string; desc: string }

export type ServerMsg =
  | { t: 'welcome'; user: { id: string; name: string } }
  | { t: 'queued'; queue: string; since: number }
  | { t: 'start'; match: MatchInfo }
  | { t: 'snap'; s: NetSnapshot }
  | { t: 'pick'; offers: UpgradeCard[]; msLeft: number }   // time left to choose
  | { t: 'end'; rewards: Rewards; levelsGained: number; profile: Profile }
  | { t: 'pong'; at: number }
  | { t: 'error'; code: string };

// ---------- validation ----------
const MAX_MSG = 1024, MAX_STR = 64;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_STR;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function parseInput(v: unknown): Input | null {
  if (!isObj(v) || !num(v.mx) || !num(v.my) || !num(v.aim) || !bool(v.shoot) || !bool(v.light) || !bool(v.skill)) return null;
  const i: Input = { mx: clamp(v.mx, -1, 1), my: clamp(v.my, -1, 1), aim: Math.abs(v.aim) <= Math.PI ? v.aim : wrapAngle(v.aim), shoot: v.shoot, light: v.light, skill: v.skill };
  if (v.tx !== undefined || v.ty !== undefined){
    if (!num(v.tx) || !num(v.ty)) return null;
    i.tx = clamp(v.tx, -1e4, 1e4); i.ty = clamp(v.ty, -1e4, 1e4);
  }
  if (v.sneak !== undefined){ if (!bool(v.sneak)) return null; i.sneak = v.sneak; }
  return i;
}

export function parseClientMsg(raw: string): ClientMsg | null {
  if (typeof raw !== 'string' || raw.length > MAX_MSG) return null;
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!isObj(m)) return null;
  switch (m.t){
    case 'hello': return str(m.token) ? { t: 'hello', token: m.token } : null;
    case 'queue': return str(m.queue) ? { t: 'queue', queue: m.queue } : null;
    case 'cancel': return { t: 'cancel' };
    case 'surrender': return { t: 'surrender' };
    case 'ping': return num(m.at) ? { t: 'ping', at: m.at } : null;
    case 'pick': return Number.isInteger(m.index) && (m.index as number) >= 0 && (m.index as number) <= 2 ? { t: 'pick', index: m.index as number } : null;
    case 'input': {
      if (!Number.isSafeInteger(m.seq) || (m.seq as number) < 0) return null;
      const i = parseInput(m.i);
      return i ? { t: 'input', seq: m.seq as number, i } : null;
    }
    default: return null;
  }
}
