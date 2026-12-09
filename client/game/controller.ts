/**
 * Runs an offline match in the browser: owns the current match, feeds it the
 * player's input every tick, turns its events into effects and screens
 * (upgrade picks, results), and updates the saved profile at the end.
 */
import { ambientStart, ambientStop, audioInit, sfxNow } from '../audio/sound';
import { QUEUES, TIER_COLOR, tierOf } from '../../shared/config/queues';
import type { SimEvent } from '../../shared/events';
import { afterRound, createMatch, finishMatch } from '../../shared/sim/match';
import { who } from '../../shared/sim/names';
import { computeRewards } from '../../shared/sim/rewards';
import { tick } from '../../shared/sim/tick';
import { choosePick, echoCount, MAX_ECHOES, resolvePickPhase } from '../../shared/sim/upgrades';
import { xpNeed } from '../../shared/stats';
import type { Game, Input, RankedQueue } from '../../shared/types';
import { $ } from '../core/dom';
import { applyRewards, PROFILE, profileIsLocal, saveProfile } from '../core/profile';
import { playerInput, setLightOn } from '../input/keyboard';
import { releaseMouse } from '../input/pointer';
import { resize } from '../render/canvas';
import { setViewMap } from '../render/view';
import { prepareMapVisuals } from '../render/world';
import { applyEvents, fx, resetFx, stepFx } from './fx';
import { isOnline, leaveOnline, onlinePick, onlineSurrender, onlineTick, onlineView } from './online';
import { endTitle } from './screens';
import type { Rewards } from '../../shared/sim/rewards';

/**
 * The running match. It is null in the menus; every function that touches it is only reached
 * while a match exists (menu code checks `if (G)` first), so it is typed as non-null.
 */
export let G: Game = null as unknown as Game;
/** Drops the current match (back to the menu). */
export const clearMatch = () => { G = null as unknown as Game; leaveOnline(); };
/** Puts a match on screen (the online driver uses this for its view of the server's match). */
export const setMatch = (g: Game) => { G = g; };

/** Starts a match against bots in this browser. */
export function startOfflineMatch(queue: string = PROFILE.queue || 'blackout'){
  G = createMatch({ queue, seed: Math.floor(Math.random() * 2 ** 31), humans: [{
    name: 'YOU', loadout: { nodes: PROFILE.nodes, gun: PROFILE.gun, skill: PROFILE.skill }, trail: PROFILE.trail, look: null, slot: 0 }] });
  setViewMap(G.world); prepareMapVisuals(G.mode); resize();
  handleEvents();
  audioInit(); ambientStart(G.mode); setTimeout(() => { sfxNow('start'); }, 50);
}

/** One fixed-rate tick: your input in, events out to effects and screens. */
export function runTick(){
  if (onlineView()) return onlineTick();
  if (!G) return;
  const inputs = new Map<number, Input>();
  if (G.state === 'play' && !(import.meta.env.DEV && window.__autopilot)) inputs.set(0, playerInput());
  tick(G, inputs);
  handleEvents();
  if (G) stepFx(fx, G);
}

/** Routes the events produced since the last call to effects and screens. */
function handleEvents(){
  const events = G.events.splice(0);
  for (const e of events) onScreenEvent(e);
  applyEvents(fx, G, events, G.player.id);
}
function onScreenEvent(e: SimEvent){
  if (e.type === 'loopStart'){ resetFx(fx); setLightOn(true); }
  else if (e.type === 'pickPhase') showPick();
  else if (e.type === 'matchEnd') showEnd();
}

/** Kill-cam: skip to the next screen. */
export function skipReplay(){ if (G && !isOnline() && G.state === 'replay'){ afterRound(G); handleEvents(); } }
/** Pick upgrade card `index` (0-2); bots pick theirs and the next loop rewinds in. */
export function chooseUpgrade(index: number){
  if (isOnline()) return onlinePick(index);
  if (!G || G.state !== 'pick') return;
  $('pick').classList.add('hidden');
  choosePick(G, 0, index);
  resolvePickPhase(G);
  handleEvents();
}
/** Surrender: counts as a loss. */
export function surrender(){ if (isOnline()) return onlineSurrender(); G.forfeit = true; finishMatch(G); handleEvents(); }
/** End screen "Play again": a new offline match, or back into the same online queue. */
export function playAgain(){
  $('end').classList.add('hidden');
  if (isOnline()){ const q = G.queue; requeue(q); return; }
  startOfflineMatch();
}
let requeue: (queue: string) => void = () => {};
/** The menu tells the controller how to queue again (it owns the queue screen). */
export function setRequeue(fn: (queue: string) => void){ requeue = fn; }

function showPick(){
  releaseMouse();
  $('pickTitle').textContent = G.sudden ? 'Tied. Sudden death is next' : `Loop ${G.loop} is over. Pick an upgrade`;
  $('pickSub').textContent = (G.kill ? `${who(G.kill.killer)} killed ${who(G.kill.victim)}.` : 'Nobody died this loop.') + ` You have ${echoCount(G, 0)} of ${MAX_ECHOES} echoes.`;
  $('cards').innerHTML = (G.offers[0] ?? []).map((u, i) =>
    `<button class="up${u.id === 'echo' ? ' echo' : ''}" data-i="${i}"><span class="k">Press ${i+1}</span><span class="n">${u.name}</span><span class="d">${u.desc}</span></button>`).join('');
  $('cards').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.onclick = () => chooseUpgrade(Number(b.dataset.i)));
  $('pick').classList.remove('hidden');
}

export interface EndInfo {
  r: Rewards; mode: string; queue: string; size: number; score: number[]; ranked: boolean; forfeit: boolean;
  ups: number; gems: number; rpBefore: number; names: string[]; online: boolean;
  /** Offline practice on an online account: no rewards. */
  practice?: boolean;
  /** Shown instead of the rewards (when the server's result never arrived). */
  note?: string;
}
function showEnd(){
  releaseMouse();
  const r = computeRewards(G, 0, { boost: PROFILE.boost });
  const rpBefore = G.ranked ? PROFILE.rp[G.queue as RankedQueue] : 0;
  if (!profileIsLocal()){
    // online accounts: practice against bots gives no rewards (the server can't check a match it didn't run)
    showEndScreen({ r: { ...r, xp: 0, coins: 0, gems: 0, rpDelta: 0, boostUsed: false }, mode: G.mode, queue: G.queue, size: G.size, score: G.score, ranked: false,
      forfeit: !!G.forfeit, ups: 0, gems: 0, rpBefore, names: G.slots.map(s => s.name), online: false, practice: true });
    return;
  }
  const { levelsGained: ups, gemsGained: gems } = applyRewards(PROFILE, r, G.queue);
  saveProfile();
  showEndScreen({ r, mode: G.mode, queue: G.queue, size: G.size, score: G.score, ranked: G.ranked, forfeit: !!G.forfeit, ups, gems, rpBefore, names: G.slots.map(s => s.name), online: false });
}
/** The end screen, from rewards worked out here (offline) or by the server (online). PROFILE already updated. */
export function showEndScreen(e: EndInfo){
  const { r, score: sc } = e, rq = e.queue as RankedQueue;
  let scoreText, rankLine = '';
  if (e.mode === 'arena') scoreText = sc.map((k, i) => [k, i]).sort((a, b) => b[0] - a[0]).map(([k, i]) => `${e.names[i]} ${k}`).join(' · ');
  else {
    const [p, b] = sc;
    scoreText = e.size > 1 ? `YOUR TEAM ${p} — ${b} ENEMY` : e.online ? `YOU ${p} — ${b} ${e.names[1] ?? 'ENEMY'}` : `YOU ${p} — ${b} BOT`;
    if (e.ranked){
      const t0 = tierOf(e.rpBefore), t1 = tierOf(PROFILE.rp[rq]), d = r.rpDelta;
      rankLine = `<div style="color:${TIER_COLOR[t1.i]}">${QUEUES[e.queue].name} rank: ${t1.name} · ${PROFILE.rp[rq]} RP (${d >= 0 ? '+' : ''}${d})${t1.i > t0.i ? ' · PROMOTED!' : t1.i < t0.i ? ' · demoted' : ''}</div>`;
    }
  }
  $('endTitle').innerHTML = endTitle(r, e.mode, e.forfeit);
  $('endScore').textContent = scoreText;
  const note = e.note ?? (e.practice ? 'Practice match: no rewards. Rewards come from online matches (Find match).' : null);
  if (note){ $('endRewards').innerHTML = `<div class="mut">${note}</div>`; $('end').classList.remove('hidden'); ambientStop(); sfxNow(!e.forfeit && r.result === 'win' ? 'win' : 'lose'); return; }
  $('endRewards').innerHTML = `<div>+${r.xp} XP${r.boostUsed ? ' (2× boost)' : ''} &nbsp; <span class="gold">+${r.coins} coins</span>${e.gems ? ` &nbsp; <span class="gem">+${e.gems} gem</span>` : ''}</div>` +
    rankLine + (e.ups ? `<div class="gold">LEVEL UP! You're level ${PROFILE.level} · +${e.ups} upgrade pick${e.ups > 1 ? 's' : ''} in the skill tree</div>` : `<div class="mut">${PROFILE.xp}/${xpNeed(PROFILE.level)} XP to level ${PROFILE.level + 1}</div>`);
  $('end').classList.remove('hidden');
  ambientStop(); sfxNow(!e.forfeit && r.result === 'win' ? 'win' : 'lose');
}
