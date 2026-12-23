/**
 * Between-loop upgrade picks, including ECHO: your last loop replays as an ally.
 * Humans choose from three offered cards; bots pick for themselves.
 */
import { TEAM_P } from '../config/constants';
import { UPGRADES } from '../config/items';
import { emit } from '../events';
import { pick, shuffle } from '../rng';
import type { Game, Upgrade } from '../types';

export const MAX_ECHOES = 3, MAX_TIER = 4;
/** Cards you already own come back twice as often, so there is something to upgrade. */
const OWNED_WEIGHT = 2;
const ROMAN = ['I', 'II', 'III', 'IV'];
/** The tier you would get by picking this card now: 1 the first time, up to 4 (5 = already at the top). */
export const nextTier = (owned: string[], name: string) => owned.filter(n => n === name).length + 1;
/** "Armor II". */
export const tierLabel = (name: string, tier: number) => `${name} ${ROMAN[tier - 1] ?? ''}`.trim();
/** Owned cards as labels, one per card, at the highest tier reached. */
export const ownedLabels = (owned: string[]) => [...new Set(owned)].map(n => tierLabel(n, nextTier(owned, n) - 1));
/** The part of your HP and damage your echoes have, by ECHO tier. */
export const ECHO_SHARES = [0.33, 0.38, 0.44, 0.5];
export const echoShare = (g: Game, slot: number) => ECHO_SHARES[Math.min(MAX_TIER, Math.max(1, nextTier(g.owned[slot], 'ECHO') - 1)) - 1];
export const echoCount = (g: Game, slot: number) => g.echoRecs.filter(r => r.slot === slot).length;

/** Three cards for a slot, never one that is already at tier IV. ECHO is always one of them until then. */
export function drawUpgrades(g: Game, slot: number): Upgrade[] {
  const open = UPGRADES.filter(u => nextTier(g.owned[slot], u.name) <= MAX_TIER);
  const pool = open.filter(u => u.id !== 'echo'), out: Upgrade[] = open.filter(u => u.id === 'echo');
  const weight = (u: Upgrade) => g.owned[slot].includes(u.name) ? OWNED_WEIGHT : 1;
  while (out.length < 3 && pool.length){
    let r = g.rng() * pool.reduce((n, u) => n + weight(u), 0), i = 0;
    while (i < pool.length - 1 && (r -= weight(pool[i])) >= 0) i++;
    out.push(pool.splice(i, 1)[0]);
  }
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
  const tier = nextTier(g.owned[slot], u.name);
  g.owned[slot].push(u.name);
  if (u.id === 'echo'){
    if (echoCount(g, slot) >= MAX_ECHOES) return;             // tier IV: no fourth echo, all three get stronger
    const e = entityOfSlot(g, slot);
    g.echoRecs.push({slot, team: e.team, inputs: e.rec, stats: g.roundStats[slot], skill: g.skills[slot], start: e.spawn, num: g.echoRecs.filter(r => r.slot === slot).length + 1});
  } else u.apply?.(g.stats[slot], tier);
}
/** A human picks card `index` of their offer. Ignored outside the pick phase or if already picked. */
export function choosePick(g: Game, slot: number, index: number){
  if (g.state !== 'pick' || g.picked[slot]) return;
  const u = g.offers[slot]?.[index]; if (!u) return;
  g.picked[slot] = u.name;
  applyUpgrade(g, slot, u);
}
const latest = (g: Game, slot: number, name: string) => tierLabel(name, nextTier(g.owned[slot], name) - 1);
/** Ends the pick phase: humans who didn't pick get a random card, bots pick, the next loop rewinds in. */
export function resolvePickPhase(g: Game){
  if (g.state !== 'pick') return;
  for (const sl of g.humanSlots) if (!g.picked[sl]) choosePick(g, sl, Math.floor(g.rng() * 3));
  let enemyPick: string | null = null;
  for (let sl = 0; sl < g.slots.length; sl++){
    if (g.humanSlots.includes(sl)) continue;
    const off = drawUpgrades(g, sl), bp = off.find(u => u.id === 'echo' && g.rng() < 0.6) || pick(g.rng, off);
    applyUpgrade(g, sl, bp); if (!enemyPick && g.slots[sl].team !== TEAM_P) enemyPick = latest(g, sl, bp.name);
  }
  g.lastPicks = [g.picked[0] ? latest(g, 0, g.picked[0]) : '-', enemyPick ?? '-'];
  g.loop++; g.state = 'rewind'; g.rewindT = 100; emit(g, {type: 'rewind'});
}
