import { beforeEach, describe, expect, it } from 'vitest';
import { PROFILE } from '../client/core/profile';
import { applyProgress, setProgressBackend } from '../client/core/progressStore';
import { ApiError } from '../client/net/api';
import { newProfile } from '../shared/progress';
import type { Profile } from '../shared/types';

beforeEach(() => { Object.assign(PROFILE, newProfile()); setProgressBackend(null); });

describe('applyProgress', () => {
  it('offline: applies the rule locally, as before', async () => {
    PROFILE.coins = 180;
    expect(await applyProgress({ act: 'buy', id: 'silenced' })).toEqual({ ok: true });
    expect(PROFILE).toMatchObject({ coins: 0, gun: 'silenced' });
    expect(await applyProgress({ act: 'buy', id: 'smg' })).toEqual({ ok: false, error: 'cannot' });
  });

  it('online: asks the server and adopts its profile', async () => {
    const calls: string[] = [];
    setProgressBackend({ act: async (act, id) => { calls.push(`${act}:${id}`); const p = { ...newProfile(), coins: 7, gun: 'silenced', guns: ['pistol', 'silenced'] } as Profile; return { profile: p }; } });
    PROFILE.coins = 180;
    expect(await applyProgress({ act: 'buy', id: 'silenced' })).toEqual({ ok: true });
    expect(calls).toEqual(['buy:silenced']);
    expect(PROFILE.coins).toBe(7);                  // the server's number, not the local guess
  });

  it('online: rolls back when the server refuses', async () => {
    setProgressBackend({ act: async () => { throw new ApiError('cannot', 400); } });
    PROFILE.coins = 180;
    expect(await applyProgress({ act: 'buy', id: 'silenced' })).toEqual({ ok: false, error: 'cannot' });
    expect(PROFILE).toMatchObject({ coins: 180, gun: 'pistol', guns: ['pistol'] });
  });

  it('does not call the server for something the rules already refuse', async () => {
    let called = false;
    setProgressBackend({ act: async () => { called = true; return { profile: newProfile() }; } });
    expect(await applyProgress({ act: 'buy', id: 'silenced' })).toEqual({ ok: false, error: 'cannot' });
    expect(called).toBe(false);
  });
});
