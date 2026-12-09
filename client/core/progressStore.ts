/**
 * Shop, loadout and skill-tree actions from the menu. Offline (no game server),
 * they change the local profile as before. Online, the change is shown at once
 * and sent to the server, whose answer replaces the profile (or undoes the
 * change if the server refuses). Settings are sent to the server too.
 */
import type { ProgressAction } from '../../shared/progress';
import { applyAction } from '../../shared/progress';
import type { Profile } from '../../shared/types';
import { ApiError } from '../net/api';
import { PROFILE, saveProfile } from './profile';

export interface ProgressBackend {
  act(act: ProgressAction['act'], id: string): Promise<{ profile: Profile }>;
  settings?(patch: Partial<Profile>): Promise<{ profile: Profile }>;
}
let backend: ProgressBackend | null = null;
/** null = offline (local profile). */
export function setProgressBackend(b: ProgressBackend | null){ backend = b; }
export const progressOnline = () => !!backend;

export async function applyProgress(a: ProgressAction): Promise<{ ok: true } | { ok: false; error: string }> {
  const before = structuredClone(PROFILE);
  const r = applyAction(PROFILE, a);                 // the same rules the server checks
  if (!r.ok) return r;
  if (!backend){ saveProfile(); return r; }
  try {
    const { profile } = await backend.act(a.act, a.id);
    Object.assign(PROFILE, profile);
    return { ok: true };
  } catch (e){
    Object.assign(PROFILE, before);
    return { ok: false, error: e instanceof ApiError ? e.code : 'offline' };
  }
}

const SETTING_KEYS = ['mode', 'cat', 'queue', 'vol', 'sfxVol', 'ambVol', 'sens', 'shake', 'muted'] as const;
let settingsTimer: ReturnType<typeof setTimeout> | null = null;
/** Saves settings: locally offline, to the server (bundled, 600 ms after the last change) online. */
export function syncSettings(){
  if (!backend?.settings){ saveProfile(); return; }
  if (settingsTimer) clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => {
    const patch = Object.fromEntries(SETTING_KEYS.map(k => [k, PROFILE[k]])) as Partial<Profile>;
    backend?.settings?.(patch).catch(() => { /* not critical: tried again on the next change */ });
  }, 600);
}
