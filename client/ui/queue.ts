/**
 * The queue screen: shown after Find match until the server starts the match.
 */
import { QUEUES } from '../../shared/config/queues';
import type { ServerMsg } from '../../shared/net/protocol';
import { $ } from '../core/dom';
import { setRequeue } from '../game/controller';
import { setOnMatchStart } from '../game/online';
import type { GameSocket } from '../net/socket';
import { QueueRequest } from '../net/queueRequest';
import { session } from '../net/session';

const request = new QueueRequest(m => session.sock?.send(m) ?? false);
const CONNECTING = 'Connecting to the game server…';
let timer: ReturnType<typeof setInterval> | null = null;
const ERRORS: Record<string, string> = {
  in_match: 'You are still in a match.', bad_queue: 'That mode does not exist.', server_error: 'The server had a problem. Try again.',
};

/** Puts you in the queue for `queue` and shows the waiting screen. */
export function findMatch(queue: string){
  $('queueTitle').textContent = `Finding a ${QUEUES[queue].name} match`;
  $('queueHint').textContent = 'Real players first. Bots fill any empty slots after 15 seconds.';
  $('queueErr').textContent = '';
  $('queueTime').textContent = '0:00';
  $('queue').classList.remove('hidden');
  if (request.find(queue)) startClock();
  else { stopClock(); $('queueErr').textContent = CONNECTING; }
}
function stopClock(){ if (timer) clearInterval(timer); timer = null; }
/** Counts your time in the queue, from the moment the server has your request. */
function startClock(){
  $('queueErr').textContent = '';
  const t0 = performance.now();
  stopClock();
  timer = setInterval(() => {
    const s = Math.floor((performance.now() - t0) / 1000);
    $('queueTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
}
export function hideQueue(){ request.stop(); $('queue').classList.add('hidden'); stopClock(); }
export function cancelQueue(){ session.sock?.send({ t: 'cancel' }); hideQueue(); }

/** Wires the queue screen (once at startup). `showHub` returns to the menu before queueing again. */
export function initQueue(showHub: () => void){
  $('queueCancel').onclick = cancelQueue;
  setOnMatchStart(hideQueue);
  setRequeue(q => { showHub(); findMatch(q); });
}
/** Keeps the queue screen in step with the connection, and shows server errors on it. */
export function watchQueue(sock: GameSocket){
  sock.on('welcome', () => { if (request.onWelcome()) startClock(); });
  sock.onState(st => {
    request.onSocketState(st);
    if (st !== 'open' && !$('queue').classList.contains('hidden')){ stopClock(); $('queueTime').textContent = '0:00'; $('queueErr').textContent = CONNECTING; }
  });
  sock.on('error', m => {
    const code = (m as Extract<ServerMsg, { t: 'error' }>).code;
    if (!$('queue').classList.contains('hidden') && ERRORS[code]) $('queueErr').textContent = ERRORS[code];
  });
}
