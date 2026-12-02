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
import { tick } from '../../shared/sim/tick';
import { choosePick, echoCount, MAX_ECHOES, resolvePickPhase } from '../../shared/sim/upgrades';
import { xpNeed } from '../../shared/stats';
import type { Game, Input, RankedQueue } from '../../shared/types';
import { $ } from '../core/dom';
import { PROFILE, saveProfile } from '../core/profile';
import { playerInput, setLightOn } from '../input/keyboard';
import { releaseMouse } from '../input/pointer';
import { resize } from '../render/canvas';
import { setViewMap } from '../render/view';
import { prepareMapVisuals } from '../render/world';
import { applyEvents, fx, resetFx, stepFx } from './fx';

/**
 * The running match. It is null in the menus; every function that touches it is only reached
 * while a match exists (menu code checks `if (G)` first), so it is typed as non-null.
 */
export let G: Game = null as unknown as Game;
/** Drops the current match (back to the menu). */
export const clearMatch = () => { G = null as unknown as Game; };

/** Starts a match against bots in this browser. */
export function startOfflineMatch(queue: string = PROFILE.queue || 'blackout'){
  G = createMatch({ queue, seed: Math.floor(Math.random() * 2 ** 31), humans: [{
    name: 'YOU', loadout: { nodes: PROFILE.nodes, gun: PROFILE.gun, skill: PROFILE.skill }, trail: PROFILE.trail, look: null }] });
  setViewMap(G.world); prepareMapVisuals(G.mode); resize();
  handleEvents();
  audioInit(); ambientStart(G.mode); setTimeout(() => { sfxNow('start'); }, 50);
}

/** One fixed-rate tick: your input in, events out to effects and screens. */
export function runTick(){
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
export function skipReplay(){ if (G && G.state === 'replay'){ afterRound(G); handleEvents(); } }
/** Pick upgrade card `index` (0-2); bots pick theirs and the next loop rewinds in. */
export function chooseUpgrade(index: number){
  if (!G || G.state !== 'pick') return;
  $('pick').classList.add('hidden');
  choosePick(G, 0, index);
  resolvePickPhase(G);
  handleEvents();
}
/** Surrender: counts as a loss. */
export function surrender(){ G.forfeit = true; finishMatch(G); handleEvents(); }

function showPick(){
  releaseMouse();
  $('pickTitle').textContent = G.sudden ? 'Tied. Sudden death is next' : `Loop ${G.loop} is over. Pick an upgrade`;
  $('pickSub').textContent = (G.kill ? `${who(G.kill.killer)} killed ${who(G.kill.victim)}.` : 'Nobody died this loop.') + ` You have ${echoCount(G, 0)} of ${MAX_ECHOES} echoes.`;
  $('cards').innerHTML = (G.offers[0] ?? []).map((u, i) =>
    `<button class="up${u.id === 'echo' ? ' echo' : ''}" data-i="${i}"><span class="k">Press ${i+1}</span><span class="n">${u.name}</span><span class="d">${u.desc}</span></button>`).join('');
  $('cards').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.onclick = () => chooseUpgrade(Number(b.dataset.i)));
  $('pick').classList.remove('hidden');
}

const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
function showEnd(){
  releaseMouse();
  const ff = !!G.forfeit, boosted = PROFILE.boost > 0, sc = G.score;
  let xp, coins, title, scoreText;
  if (G.mode === 'arena'){
    const place = ff ? sc.length : 1 + sc.filter((k, i) => i !== 0 && k > sc[0]).length;
    xp = [70, 45, 30, 30][place - 1] + (ff ? 0 : sc[0] * 5); coins = [50, 30, 20, 20][place - 1] + (ff ? 0 : sc[0] * 3);
    title = ff ? '<span class="b">Surrendered</span>' : place === 1 ? '<span class="a">1st place</span>' : `<span class="b">${ordinal(place)} place</span>`;
    scoreText = sc.map((k, i) => [k, i]).sort((a, b) => b[0] - a[0]).map(([k, i]) => `${G.slots[i].name} ${k}`).join(' · ');
  } else {
    const [p, b] = sc, win = !ff && p > b, draw = !ff && p === b;
    xp = (win ? 70 : draw ? 45 : 30) + (ff ? 0 : p * 15); coins = (win ? 50 : draw ? 30 : 20) + (ff ? 0 : p * 10);
    title = ff ? '<span class="b">Surrendered</span>' : win ? '<span class="a">Victory</span>' : draw ? 'Draw' : '<span class="b">Defeat</span>';
    scoreText = G.size > 1 ? `YOUR TEAM ${p} — ${b} ENEMY` : `YOU ${p} — ${b} BOT`;
    if (G.ranked){
      const rq = G.queue as RankedQueue, before = PROFILE.rp[rq], t0 = tierOf(before);
      const delta = win ? 25 : draw ? 0 : -18;
      PROFILE.rp[rq] = Math.max(0, before + delta);
      const t1 = tierOf(PROFILE.rp[rq]);
      G.rankLine = `<div style="color:${TIER_COLOR[t1.i]}">${QUEUES[G.queue].name} rank: ${t1.name} · ${PROFILE.rp[rq]} RP (${delta >= 0 ? '+' : ''}${delta})${t1.i > t0.i ? ' · PROMOTED!' : t1.i < t0.i ? ' · demoted' : ''}</div>`;
    }
  }
  if (boosted){ xp *= 2; PROFILE.boost--; }
  PROFILE.xp += xp; PROFILE.coins += coins;
  let ups = 0, gems = 0;
  while (PROFILE.xp >= xpNeed(PROFILE.level)){ PROFILE.xp -= xpNeed(PROFILE.level); PROFILE.level++; PROFILE.sp++; ups++; if (PROFILE.level % 10 === 0){ PROFILE.gems++; gems++; } }
  saveProfile();
  $('endTitle').innerHTML = title;
  $('endScore').textContent = scoreText;
  $('endRewards').innerHTML = `<div>+${xp} XP${boosted ? ' (2× boost)' : ''} &nbsp; <span class="gold">+${coins} coins</span>${gems ? ` &nbsp; <span class="gem">+${gems} gem</span>` : ''}</div>` +
    (G.rankLine || '') + (ups ? `<div class="gold">LEVEL UP! You're level ${PROFILE.level} · +${ups} upgrade pick${ups > 1 ? 's' : ''} in the skill tree</div>` : `<div class="mut">${PROFILE.xp}/${xpNeed(PROFILE.level)} XP to level ${PROFILE.level + 1}</div>`);
  $('end').classList.remove('hidden');
  ambientStop(); sfxNow(G.forfeit ? 'lose' : (G.mode === 'arena' ? (1 + sc.filter((k, i) => i && k > sc[0]).length === 1) : sc[0] > sc[1]) ? 'win' : 'lose');
}
