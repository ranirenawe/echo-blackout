/**
 * Shop, loadout, skill tree and settings. Every change is checked by the shared
 * rules and saved in one transaction with the profile row locked, so two tabs
 * acting at once can't spend the same coins twice.
 */
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { QUEUES } from '../shared/config/queues';
import { PROGRESS_ACTS, applyAction, type ProgressAct } from '../shared/progress';
import type { Db } from './db';
import { SETTING_KEYS, loadProfile, saveProfile } from './profiles';

type SettingKey = typeof SETTING_KEYS[number];
const isSettingKey = (k: string): k is SettingKey => (SETTING_KEYS as readonly string[]).includes(k);

const isNum = (lo: number, hi: number) => (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isBool = (v: unknown) => typeof v === 'boolean';
const SETTING_CHECKS: Record<SettingKey, (v: unknown) => boolean> = {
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
    if (!keys.length || keys.some(k => !isSettingKey(k) || !SETTING_CHECKS[k](b![k]))) return reply.code(400).send({ error: 'bad_request' });
    const profile = await db.tx(async q => {
      const p = await loadProfile(q, req.user.id, true);
      for (const k of keys as SettingKey[]) (p as unknown as Record<SettingKey, unknown>)[k] = b![k];   // only whitelisted keys
      await saveProfile(q, req.user.id, p);
      return p;
    });
    return { profile };
  });
}
