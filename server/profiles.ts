/**
 * Reads and writes a player's profile row, mapped to the shared `Profile` shape.
 * Menu choices and audio/input settings live in the `settings` jsonb column.
 */
import { newProfile } from '../shared/progress';
import type { Profile } from '../shared/types';
import type { Db } from './db';

export const SETTING_KEYS = ['mode', 'cat', 'queue', 'vol', 'sfxVol', 'ambVol', 'sens', 'shake', 'muted'] as const;
type SettingKey = typeof SETTING_KEYS[number];

interface Row {
  xp: number; level: number; coins: number; gems: number; sp: number; boost: number;
  nodes: string[]; guns: string[]; gun: string; skill: string; skills_owned: string[];
  skins: string[]; skin: string; trails: string[]; trail: string;
  rp_solo: number; rp_duo: number; rp_squad: number; settings: Partial<Pick<Profile, SettingKey>>;
}

export async function createProfile(q: Db, userId: string): Promise<void> {
  await q.query('insert into profiles (user_id) values ($1)', [userId]);
}

/** `forUpdate` locks the row until the surrounding transaction ends. */
export async function loadProfile(q: Db, userId: string, forUpdate = false): Promise<Profile> {
  const { rows } = await q.query<Row>(`select * from profiles where user_id = $1${forUpdate ? ' for update' : ''}`, [userId]);
  if (!rows.length) throw new Error(`no profile for ${userId}`);
  const r = rows[0], d = newProfile();
  const settings = Object.fromEntries(SETTING_KEYS.filter(k => k in (r.settings || {})).map(k => [k, r.settings[k]]));
  return { ...d, ...settings,
    xp: r.xp, level: r.level, coins: r.coins, gems: r.gems, sp: r.sp, boost: r.boost,
    nodes: r.nodes, guns: r.guns, gun: r.gun, skill: r.skill, skillsOwned: r.skills_owned,
    skins: r.skins, skin: r.skin, trails: r.trails, trail: r.trail,
    rp: { solo: r.rp_solo, duo: r.rp_duo, squad: r.rp_squad } };
}

export async function saveProfile(q: Db, userId: string, p: Profile): Promise<void> {
  const settings = Object.fromEntries(SETTING_KEYS.map(k => [k, p[k]]));
  await q.query(`update profiles set xp=$2, level=$3, coins=$4, gems=$5, sp=$6, boost=$7, nodes=$8, guns=$9, gun=$10, skill=$11,
      skills_owned=$12, skins=$13, skin=$14, trails=$15, trail=$16, rp_solo=$17, rp_duo=$18, rp_squad=$19, settings=$20 where user_id=$1`,
    [userId, p.xp, p.level, p.coins, p.gems, p.sp, p.boost, p.nodes, p.guns, p.gun, p.skill,
     p.skillsOwned, p.skins, p.skin, p.trails, p.trail, p.rp.solo, p.rp.duo, p.rp.squad, JSON.stringify(settings)]);
}
