/**
 * The queue screen: shown after Find match until the server starts the match.
 */
import { QUEUES } from '../../shared/config/queues';
import type { ServerMsg } from '../../shared/net/protocol';
import { $ } from '../core/dom';
import { setRequeue } from '../game/controller';
import { setOnMatchStart } from '../game/online';
import type { GameSocket } from '../net/socket';
import { session } from '../net/session';

let timer: ReturnType<typeof setInterval> | null = null;
const ERRORS: Record<string, string> = {
  in_match: 'You are still in a match.', bad_queue: 'That mode does not exist.', server_error: 'The server had a problem. Try again.',
};

/** Puts you in the queue for `queue` and shows the waiting screen. */
export function findMatch(queue: string){
  const sock = session.sock;
  $('queueTitle').textContent = `Finding a ${QUEUES[queue].name} match`;
  $('queueHint').textContent = 'Real players first. Bots fill any empty slots after 15 seconds.';
  $('queueErr').textContent = '';
  $('queueTime').textContent = '0:00';
  $('queue').classList.remove('hidden');
  if (!sock || !sock.send({ t: 'queue', queue })){ $('queueErr').textContent = 'Not connected to the game server. Reconnecting…'; return; }
  const t0 = performance.now();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    const s = Math.floor((performance.now() - t0) / 1000);
    $('queueTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
}
export function hideQueue(){ $('queue').classList.add('hidden'); if (timer) clearInterval(timer); timer = null; }
export function cancelQueue(){ session.sock?.send({ t: 'cancel' }); hideQueue(); }

/** Wires the queue screen (once at startup). `showHub` returns to the menu before queueing again. */
export function initQueue(showHub: () => void){
  $('queueCancel').onclick = cancelQueue;
  setOnMatchStart(hideQueue);
  setRequeue(q => { showHub(); findMatch(q); });
}
/** Server errors are shown on the queue screen. */
export function watchQueueErrors(sock: GameSocket){
  sock.on('error', m => {
    const code = (m as Extract<ServerMsg, { t: 'error' }>).code;
    if (!$('queue').classList.contains('hidden') && ERRORS[code]) $('queueErr').textContent = ERRORS[code];
  });
}
