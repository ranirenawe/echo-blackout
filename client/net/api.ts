/**
 * The game server's HTTP API, from the browser: guest accounts, the profile,
 * shop / skill-tree actions and settings. The session token is kept in
 * localStorage (never in a URL) and sent as a Bearer token.
 */
import type { ProgressAct } from '../../shared/progress';
import type { Profile } from '../../shared/types';

export interface TokenStore { get(): string | null; set(token: string | null): void }
export interface Me { user: { id: string; name: string }; profile: Profile }

/** The browser's store (localStorage key `eb.token`). */
export const localTokenStore: TokenStore = {
  get(){ try { return localStorage.getItem('eb.token'); } catch { return null; } },
  set(t){ try { if (t) localStorage.setItem('eb.token', t); else localStorage.removeItem('eb.token'); } catch { /* private mode */ } },
};

/** A refusal from the server, e.g. code 'cannot' (not enough coins) or 'name_taken'. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number){ super(code); }
}

export class Api {
  constructor(private base: string, private store: TokenStore, private fetchImpl: typeof fetch = (...a) => fetch(...a)){}

  get token(){ return this.store.get(); }

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    const t = this.store.get();
    if (t) headers.authorization = `Bearer ${t}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    let res: Response;
    try { res = await this.fetchImpl(this.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new ApiError('offline', 0); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError((data as { error?: string } | null)?.error ?? `http_${res.status}`, res.status);
    return data as T;
  }

  /** Signs in with the stored token, or makes a new guest account when there is none or it stopped working. */
  async ensureGuest(): Promise<Me> {
    if (this.store.get()){
      try { return await this.req<Me>('GET', '/me'); }
      catch (e){ if (!(e instanceof ApiError) || e.status !== 401) throw e; this.store.set(null); }
    }
    const g = await this.req<{ token: string }>('POST', '/auth/guest');
    this.store.set(g.token);
    return this.req<Me>('GET', '/me');
  }

  act(act: ProgressAct, id: string){ return this.req<{ profile: Profile }>('POST', '/profile/action', { act, id }); }
  settings(patch: Partial<Profile>){ return this.req<{ profile: Profile }>('PUT', '/profile/settings', patch); }
  rename(name: string){ return this.req<{ user: Me['user'] }>('PATCH', '/me/name', { name }); }
}
