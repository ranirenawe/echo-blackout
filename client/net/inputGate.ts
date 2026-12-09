/**
 * Decides when your controls may be sent. After any connection change the server
 * numbers inputs from 0 again once it puts you back in the match (the `start` message),
 * so anything sent before that would carry stale numbers and be ignored.
 */
import type { SocketState } from './socket';

export class InputGate {
  open = false;
  onStart(){ this.open = true; }
  onSocketState(_s: SocketState){ this.open = false; }
}
