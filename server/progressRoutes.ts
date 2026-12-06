/**
 * Shop, loadout, skill tree and settings. Every change is checked by the shared
 * rules and saved in one transaction with the profile row locked, so two tabs
 * acting at once can't spend the same coins twice.
 */
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { QUEUES } from '../shared/config/queues';
import { PROGRESS_ACTS, applyAction, type ProgressAct } from '../shared/progress';
import type { Profile } from '../shared/types';
import type { Db } from './db';
import { loadProfile, saveProfile } from './profiles';

const isNum = (lo: number, hi: number) => (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isBool = (v: unknown) => typeof v === 'boolean';
const SETTING_CHECKS: Record<string, (v: unknown) => boolean> = {
  vol: isNum(0, 1), sfxVol: isNum(0, 1), ambVol: isNum(0, 1), sens: isNum(0.1, 5),
  shake: isBool, muted: isBool,
  mode: v => typeof v === 'string' && Object.prototype.hasOwnProperty.call(QUEUES, v),
  queue: v => typeof v === 'string' && Object.prototype.hasOwnProperty.call(QUEUES, v),
  cat: v => v === 'casual' || v === 'ranked',
};

export function progressRoutes(app: FastifyInstance, db: Db, requireUser: preHandlerAsyncHookHandler){
  app.post('/profile/action', { preHandler: requireUser }, async (req, reply) => {
    const b = req.body as { act?: unknown; id?: unknown } | null;
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || b.id.length > 32 || !PROGRESS_ACTS.includes(b.act as ProgressAct))
      return reply.code(400).send({ error: 'bad_request' });
    const action = { act: b.act as ProgressAct, id: b.id };
    const out = await db.tx(async q => {
      const profile = await loadProfile(q, req.user.id, true);
      const r = applyAction(profile, action);
      if (r.ok) await saveProfile(q, req.user.id, profile);
      return { r, profile };
    });
    if (!out.r.ok) return reply.code(400).send({ error: out.r.error });
    return { profile: out.profile };
  });

  app.put('/profile/settings', { preHandler: requireUser }, async (req, reply) => {
    const b = req.body as Record<string, unknown> | null;
    const keys = b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b) : [];
    if (!keys.length || keys.some(k => !SETTING_CHECKS[k] || !SETTING_CHECKS[k](b![k]))) return reply.code(400).send({ error: 'bad_request' });
    const profile = await db.tx(async q => {
      const p = await loadProfile(q, req.user.id, true);
      Object.assign(p, b as Partial<Profile>);
      await saveProfile(q, req.user.id, p);
      return p;
    });
    return { profile };
  });
}
