/**
 * The online session: the signed-in account, the API client and the game socket.
 * Started once at load when the game has a server address; without one, or if
 * the server can't be reached, the game stays in offline mode.
 */
import type { Profile } from '../../shared/types';
import { PROFILE, setProfileSource } from '../core/profile';
import { setProgressBackend } from '../core/progressStore';
import { useSocket } from '../game/online';
import { watchQueueErrors } from '../ui/queue';
import { Api, localTokenStore, type Me } from './api';
import { SERVER_URL, wsUrlFor } from './config';
import { GameSocket } from './socket';
import { wakeServer } from './wake';

export type SessionStatus = 'offline' | 'connecting' | 'waking' | 'online' | 'unavailable';
export const session: { status: SessionStatus; user: Me['user'] | null; api: Api | null; sock: GameSocket | null } =
  { status: SERVER_URL ? 'connecting' : 'offline', user: null, api: null, sock: null };

/** Signs in (as a guest the first time) and connects; `onChange` re-renders the menu. */
export async function startSession(onChange: () => void){
  if (!SERVER_URL) return;
  const api = new Api(SERVER_URL, localTokenStore);
  const up = await wakeServer(SERVER_URL, { fetch: (...a) => fetch(...a), sleep: ms => new Promise(r => setTimeout(r, ms)), now: () => Date.now(),
    onSlow: () => { session.status = 'waking'; onChange(); } });
  if (!up){ session.status = 'unavailable'; onChange(); return; }
  session.status = 'connecting';
  try {
    const me = await api.ensureGuest();
    adoptProfile(me.profile);
    session.user = me.user; session.api = api; session.status = 'online';
    setProfileSource('server');
    setProgressBackend(api);
    const sock = new GameSocket(wsUrlFor(SERVER_URL), () => api.token);
    session.sock = sock;
    useSocket(sock);
    watchQueueErrors(sock);
  } catch {
    session.status = 'unavailable';                // play offline; online shows as unavailable
  }
  onChange();
}

/** Replaces the profile with the server's (the server is the truth online). */
export function adoptProfile(p: Profile){ Object.assign(PROFILE, p); }

/** Changes your display name; returns an error code, or null on success. */
export async function rename(name: string): Promise<string | null> {
  if (!session.api) return 'offline';
  try { const r = await session.api.rename(name); session.user = r.user; return null; }
  catch (e){ return (e as { code?: string }).code ?? 'offline'; }
}
