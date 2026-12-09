/**
 * Where the game server is. Set VITE_SERVER_URL at build time (e.g. https://echo-blackout.onrender.com).
 * Unset: the game is offline-only, exactly as before online play existed.
 */
const raw = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
export const SERVER_URL: string | null = raw ? raw.replace(/\/+$/, '') : null;
/** The WebSocket address for the same server. */
export const wsUrlFor = (base: string) => base.replace(/^http/, 'ws') + '/play';
