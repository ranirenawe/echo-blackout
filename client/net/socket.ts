/**
 * The game WebSocket from the browser. Signs in with `hello` on every connect,
 * reconnects by itself with a short backoff when the connection drops, and
 * measures the round-trip time with pings. It stops for good when the server
 * says the token is bad (4001) or the game was opened in another tab (4002).
 */
import type { ClientMsg, ServerMsg } from '../../shared/net/protocol';

export type SocketState = 'connecting' | 'open' | 'reconnecting' | 'closed';
type WSLike = { readyState: number; send(d: string): void; close(code?: number): void;
  onopen: ((ev: unknown) => void) | null; onmessage: ((ev: { data: unknown }) => void) | null; onclose: ((ev: { code: number }) => void) | null; onerror: ((ev: unknown) => void) | null };
/** Any WebSocket class (the browser's, or `ws` in Node tests). */
type WSCtor = new (url: string) => object;

const STOP_CODES = new Set([4001, 4002]);
const OPEN = 1;

export class GameSocket {
  state: SocketState = 'connecting';
  /** Round-trip time in ms (NaN until measured). */
  rtt = NaN;
  /** The close code that stopped the socket for good, if any. */
  closeCode: number | null = null;
  private ws: WSLike | null = null;
  private attempt = 0;
  private handlers = new Map<string, Set<(m: ServerMsg) => void>>();
  private stateHandlers = new Set<(s: SocketState) => void>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private Impl: WSCtor; private backoff: number[]; private pingMs: number;

  constructor(private url: string, private token: () => string | null, opts: { WebSocketImpl?: WSCtor; backoffMs?: number[]; pingMs?: number } = {}){
    this.Impl = opts.WebSocketImpl ?? (WebSocket as unknown as WSCtor);
    this.backoff = opts.backoffMs ?? [500, 1000, 2000, 4000];
    this.pingMs = opts.pingMs ?? 2000;
    this.connect();
  }

  /** Listens for one message type, or every message with '*'. */
  on(type: ServerMsg['t'] | '*', fn: (m: ServerMsg) => void){
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(fn);
    return () => { this.handlers.get(type)?.delete(fn); };
  }
  onState(fn: (s: SocketState) => void){ this.stateHandlers.add(fn); return () => { this.stateHandlers.delete(fn); }; }

  /** Sends if connected; returns false (and drops the message) otherwise. */
  send(m: ClientMsg): boolean {
    if (!this.ws || this.ws.readyState !== OPEN || this.state !== 'open') return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  close(){
    this.setState('closed');
    this.stopTimers();
    const ws = this.ws; this.ws = null;
    if (ws){ ws.onclose = null; try { ws.close(1000); } catch { /* already closed */ } }
  }

  private connect(){
    let ws: WSLike;
    try { ws = new this.Impl(this.url) as WSLike; }
    catch { this.scheduleRetry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      const t = this.token();
      this.setState('open');
      if (t) ws.send(JSON.stringify({ t: 'hello', token: t } satisfies ClientMsg));
      this.pingTimer = setInterval(() => this.send({ t: 'ping', at: performance.now() }), this.pingMs);
    };
    ws.onmessage = ev => {
      let m: ServerMsg;
      try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.t === 'welcome') this.attempt = 0;
      if (m.t === 'pong') this.rtt = performance.now() - m.at;
      for (const key of [m.t, '*']) for (const fn of this.handlers.get(key) ?? []) fn(m);
    };
    ws.onerror = () => { /* onclose follows */ };
    ws.onclose = ev => {
      this.stopTimers();
      this.ws = null;
      if (this.state === 'closed') return;
      if (STOP_CODES.has(ev.code)){ this.closeCode = ev.code; this.setState('closed'); return; }
      this.scheduleRetry();
    };
  }

  private scheduleRetry(){
    this.setState('reconnecting');
    const wait = this.backoff[Math.min(this.attempt++, this.backoff.length - 1)];
    this.retryTimer = setTimeout(() => { this.retryTimer = null; if (this.state !== 'closed') this.connect(); }, wait);
  }
  private stopTimers(){
    if (this.pingTimer) clearInterval(this.pingTimer); this.pingTimer = null;
    if (this.retryTimer) clearTimeout(this.retryTimer); this.retryTimer = null;
  }
  private setState(s: SocketState){
    if (this.state === s) return;
    this.state = s;
    for (const fn of this.stateHandlers) fn(s);
  }
}
