/**
 * Online matches in the browser: listens to the game socket, keeps a NetView
 * of the running match, sends your controls every tick, and shows the pick
 * and end screens from what the server says. Online matches can't be paused.
 */
import { ambientStart, ambientStop, audioInit, sfxNow } from '../audio/sound';
import { QUEUES } from '../../shared/config/queues';
import type { MatchInfo, ServerMsg, UpgradeCard } from '../../shared/net/protocol';
import type { RankedQueue } from '../../shared/types';
import { $ } from '../core/dom';
import { PROFILE } from '../core/profile';
import { playerInput, setLightOn } from '../input/keyboard';
import { releaseMouse } from '../input/pointer';
import { NetView } from '../net/netView';
import type { GameSocket } from '../net/socket';
import { resize } from '../render/canvas';
import { setViewMap } from '../render/view';
import { prepareMapVisuals } from '../render/world';
import { G, setMatch, showEndScreen } from './controller';
import { applyEvents, fx, resetFx, stepFx } from './fx';
import { needFallbackEnd, pickCountdown } from './screens';
import { InputGate } from '../net/inputGate';
import { adoptProfile, session } from '../net/session';

let sock: GameSocket | null = null;
let view: NetView | null = null;
let matchId: string | null = null;
let shown = false;                       // the match has been put on screen
let pickTimer: ReturnType<typeof setInterval> | null = null;
let pickAt: number | null = null;        // snapshots received when the pick message came
const gate = new InputGate();
let endShown = false;
let overSince: number | null = null;     // when the newest snapshot first said 'over'
let rejoinWait: number | null = null;    // reconnected, waiting for the server to put us back
/** Called when a match starts (the menu hides its queue screen). */
let onMatchStart: () => void = () => {};

export const onlineView = () => view;
export const onlineSocket = () => sock;
/** True while an online match is on screen. */
export const isOnline = () => !!view && G === view.g;
export function setOnMatchStart(fn: () => void){ onMatchStart = fn; }

/** Connects the online driver to a game socket (once, at startup). */
export function useSocket(s: GameSocket){
  sock = s;
  s.on('start', m => onStart((m as Extract<ServerMsg, { t: 'start' }>).match));
  s.on('snap', m => view?.onSnapshot((m as Extract<ServerMsg, { t: 'snap' }>).s, performance.now()));
  s.on('pick', m => { const p = m as Extract<ServerMsg, { t: 'pick' }>; pickAt = view?.received ?? null; showPick(p.offers, p.msLeft); });
  s.on('end', m => onEnd(m as Extract<ServerMsg, { t: 'end' }>));
  s.onState(st => {
    gate.onSocketState(st);
    if (st === 'open' && view && !endShown) rejoinWait = performance.now();
    $('netBanner').classList.toggle('hidden', !(view && (st === 'reconnecting' || st === 'connecting')));
    if (st === 'closed' && s.closeCode === 4002) $('netBanner').textContent = 'The game was opened in another tab';
  });
}

function onStart(info: MatchInfo){
  gate.onStart(); rejoinWait = null;
  if (view && matchId === info.id){ view.resetPrediction(); return; }   // rejoined the same match
  view = new NetView(info); matchId = info.id; shown = false; endShown = false; overSince = null; pickAt = null;
  for (const id of ['hub', 'end', 'pick', 'pause']) $(id).classList.add('hidden');
  onMatchStart();
}

/** One 60 Hz tick of an online match: your controls out, the latest view in. */
export function onlineTick(){
  if (!view || !view.ready) return;
  const g = view.g;
  if (!shown){
    shown = true; setMatch(g);
    setViewMap(g.world); prepareMapVisuals(g.mode); resize();
    resetFx(fx); setLightOn(true);
    audioInit(); ambientStart(g.mode); setTimeout(() => sfxNow('start'), 50);
  }
  const now = performance.now();
  if (g.state === 'play' && gate.open){
    const inp = playerInput(), seq = view.localInput(inp);
    sock?.send({ t: 'input', seq, i: inp });
  }
  view.frame(now);
  if (pickAt !== null && view.pickPhaseOver(pickAt)){ pickAt = null; hidePick(); }
  if (view.lastSnapshot?.state === 'over') overSince ??= now;
  if (needFallbackEnd({ now, endShown, overSince, rejoinedWithoutMatchSince: rejoinWait })){ showFallbackEnd(); return; }
  const events = view.drainEvents();
  for (const e of events) if (e.type === 'loopStart'){ resetFx(fx); setLightOn(true); }
  applyEvents(fx, g, events, g.player.id);
  stepFx(fx, g);
}

// ---------- screens ----------

function showPick(offers: UpgradeCard[], msLeft: number){
  if (!view) return;
  releaseMouse();
  const g = view.g, t0 = performance.now();
  $('pickTitle').textContent = g.sudden ? 'Tied. Sudden death is next' : `Loop ${g.loop} is over. Pick an upgrade`;
  const tick = () => { $('pickSub').textContent = pickCountdown(msLeft, performance.now() - t0); };
  tick(); if (pickTimer) clearInterval(pickTimer); pickTimer = setInterval(tick, 250);
  $('cards').innerHTML = offers.map((u, i) =>
    `<button class="up${u.id === 'echo' ? ' echo' : ''}" data-i="${i}"><span class="k">Press ${i+1}</span><span class="n">${u.name}</span><span class="d">${u.desc}</span></button>`).join('');
  $('cards').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.onclick = () => onlinePick(Number(b.dataset.i)));
  $('pick').classList.remove('hidden');
}
/** Sends your pick; the screen waits for the others until the server moves on. */
export function onlinePick(index: number){
  if (!sock || $('pick').classList.contains('hidden') || $('cards').dataset.done) return;
  sock.send({ t: 'pick', index });
  $('cards').dataset.done = '1';
  $('cards').innerHTML = '<div class="mut">Waiting for the other players…</div>';
}
function hidePick(){
  if ($('pick').classList.contains('hidden')) return;
  $('pick').classList.add('hidden'); delete $('cards').dataset.done;
  if (pickTimer) clearInterval(pickTimer); pickTimer = null;
}

let surrendered = false;
/** Surrender: you leave with a loss; a bot finishes the match for you. */
export function onlineSurrender(){ surrendered = true; sock?.send({ t: 'surrender' }); }

function onEnd(m: Extract<ServerMsg, { t: 'end' }>){
  if (endShown) return;
  endShown = true; rejoinWait = null;
  hidePick(); releaseMouse();
  const queue = view?.g.queue ?? PROFILE.queue, rq = queue as RankedQueue;
  const before = { level: PROFILE.level, rp: PROFILE.rp[rq] ?? 0 };
  Object.assign(PROFILE, m.profile);                       // the server's numbers are the truth
  const gems = Math.floor(PROFILE.level / 10) - Math.floor(before.level / 10);
  const g = view?.g;
  showEndScreen({ r: m.rewards, mode: g?.mode ?? QUEUES[queue].map, queue, size: g?.size ?? 1, score: g?.score ?? [], ranked: QUEUES[queue].cat === 'ranked',
    forfeit: surrendered, ups: m.levelsGained, gems, rpBefore: before.rp, names: g?.slots.map(s => s.name) ?? [], online: true });
  surrendered = false;
  ambientStop();
}

/** The result never arrived: show the final score and fetch the account's numbers again. */
function showFallbackEnd(){
  endShown = true; rejoinWait = null;
  hidePick(); releaseMouse();
  const g = view?.g, queue = g?.queue ?? PROFILE.queue;
  const [a = 0, b = 0] = g?.score ?? [];
  showEndScreen({ r: { result: a > b ? 'win' : a < b ? 'loss' : 'draw', xp: 0, coins: 0, gems: 0, rpDelta: 0, boostUsed: false }, mode: g?.mode ?? QUEUES[queue].map, queue,
    size: g?.size ?? 1, score: g?.score ?? [], ranked: false, forfeit: surrendered, ups: 0, gems: 0, rpBefore: 0, names: g?.slots.map(s => s.name) ?? [], online: true,
    note: 'Match over. The connection dropped before the result arrived; your rewards are saved on your account.' });
  surrendered = false;
  session.api?.ensureGuest().then(m => adoptProfile(m.profile)).catch(() => {});
  ambientStop();
}

/** Leaves the online match view (back to the menu). */
export function leaveOnline(){ view = null; matchId = null; shown = false; pickAt = null; overSince = null; rejoinWait = null; hidePick(); }
