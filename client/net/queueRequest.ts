/**
 * Remembers that you are looking for a match, so the request survives a connection that
 * is still opening or drops: it is sent (again) once the server has signed you in.
 */
import type { ClientMsg } from '../../shared/net/protocol';
import type { SocketState } from './socket';

export class QueueRequest {
  private want: string | null = null;
  private sent = false;
  constructor(private send: (m: ClientMsg) => boolean){}

  /** Look for a match. False: not connected yet, it goes out on the next welcome. */
  find(queue: string): boolean { this.want = queue; this.sent = false; return this.flush(); }
  /** Cancelled, or the match started. */
  stop(){ this.want = null; this.sent = false; }
  /** The server forgets the queue when the connection goes. */
  onSocketState(s: SocketState){ if (s !== 'open') this.sent = false; }
  /** Signed in. True if the request went out now. */
  onWelcome(): boolean { return this.want !== null && !this.sent && this.flush(); }

  private flush(): boolean {
    this.sent = this.send({ t: 'queue', queue: this.want! });
    return this.sent;
  }
}
