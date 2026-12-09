/**
 * Between-loop upgrade picks, including ECHO: your last loop replays as an ally.
 * Humans choose from three offered cards; bots pick for themselves.
 */
import { TEAM_P } from '../config/constants';
import { UPGRADES } from '../config/items';
import { emit } from '../events';
import { pick, shuffle } from '../rng';
import type { Game, Upgrade } from '../types';

export const MAX_ECHOES = 3, ECHO_DMG = 0.33;
export const echoCount = (g: Game, slot: number) => g.echoRecs.filter(r => r.slot === slot).length;

/** Three cards for a slot. ECHO is always one of them until that slot has 3 echoes. */
export function drawUpgrades(g: Game, slot: number): Upgrade[] {
  const pool = UPGRADES.filter(u => u.id !== 'echo'), out: Upgrade[] = echoCount(g, slot) < MAX_ECHOES ? [UPGRADES.find(u => u.id === 'echo')!] : [];
  while (out.length < 3) out.push(pool.splice(Math.floor(g.rng() * pool.length), 1)[0]);
  return shuffle(g.rng, out);
}
/** Deals cards to every human and waits for their picks. */
export function enterPickPhase(g: Game){
  g.offers = {}; g.picked = {};
  for (const sl of g.humanSlots) g.offers[sl] = drawUpgrades(g, sl);
  g.state = 'pick';
  emit(g, {type: 'pickPhase'});
}
function entityOfSlot(g: Game, slot: number){ return slot === 0 ? g.player : g.bots[slot - 1]; }
function applyUpgrade(g: Game, slot: number, u: Upgrade){
  g.owned[slot].push(u.name);
  if (u.id === 'echo'){
    const e = entityOfSlot(g, slot);
    g.echoRecs.push({slot, team: e.team, inputs: e.rec, stats: g.roundStats[slot], skill: g.skills[slot], start: e.spawn, num: g.echoRecs.filter(r => r.slot === slot).length + 1});
  } else u.apply?.(g.stats[slot]);
}
/** A human picks card `index` of their offer. Ignored outside the pick phase or if already picked. */
export function choosePick(g: Game, slot: number, index: number){
  if (g.state !== 'pick' || g.picked[slot]) return;
  const u = g.offers[slot]?.[index]; if (!u) return;
  g.picked[slot] = u.name;
  applyUpgrade(g, slot, u);
}
/** Ends the pick phase: humans who didn't pick get a random card, bots pick, the next loop rewinds in. */
export function resolvePickPhase(g: Game){
  if (g.state !== 'pick') return;
  for (const sl of g.humanSlots) if (!g.picked[sl]) choosePick(g, sl, Math.floor(g.rng() * 3));
  let enemyPick: Upgrade | null = null;
  for (let sl = 0; sl < g.slots.length; sl++){
    if (g.humanSlots.includes(sl)) continue;
    const off = drawUpgrades(g, sl), bp = off.find(u => u.id === 'echo' && g.rng() < 0.6) || pick(g.rng, off);
    applyUpgrade(g, sl, bp); if (!enemyPick && g.slots[sl].team !== TEAM_P) enemyPick = bp;
  }
  g.lastPicks = [g.picked[0] ?? '-', enemyPick ? enemyPick.name : '-'];
  g.loop++; g.state = 'rewind'; g.rewindT = 100; emit(g, {type: 'rewind'});
}
