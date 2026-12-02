/**
 * Between-loop upgrade picks, including ECHO: your last loop replays as an ally.
 */
import { TEAM_P } from '../../shared/config/constants';
import { UPGRADES } from '../../shared/config/items';
import { $ } from '../core/dom';
import { pick } from '../../shared/rng';
import { G } from './match';
import { emit } from '../../shared/events';
import { releaseMouse } from '../input/pointer';
import { who } from './helpers';
import type { Upgrade } from '../../shared/types';

export const MAX_ECHOES = 3, ECHO_DMG = 0.33;
const echoCount = (slot: number) => G.echoRecs.filter(r => r.slot === slot).length;
function draw3(slot = 0){
  // ECHO is one of the three cards until you have 3 echoes this match
  const pool = UPGRADES.filter(u => u.id !== 'echo'), out: Upgrade[] = echoCount(slot) < MAX_ECHOES ? [UPGRADES.find(u => u.id === 'echo')!] : [];
  while (out.length < 3) out.push(pool.splice(Math.floor(G.rng() * pool.length), 1)[0]);
  return out.sort(() => G.rng() - 0.5);
}
export function showPick(){
  const offer = G.offer = draw3(0); G.state = 'pick'; releaseMouse();
  $('pickTitle').textContent = G.sudden ? 'Tied. Sudden death is next' : `Loop ${G.loop} is over. Pick an upgrade`;
  $('pickSub').textContent = (G.kill ? `${who(G.kill.killer)} killed ${who(G.kill.victim)}.` : 'Nobody died this loop.') + ` You have ${echoCount(0)} of ${MAX_ECHOES} echoes.`;
  $('cards').innerHTML = offer.map((u, i) =>
    `<button class="up${u.id === 'echo' ? ' echo' : ''}" data-i="${i}"><span class="k">Press ${i+1}</span><span class="n">${u.name}</span><span class="d">${u.desc}</span></button>`).join('');
  $('cards').querySelectorAll('button').forEach(b => b.onclick = () => choose(Number(b.dataset.i)));
  $('pick').classList.remove('hidden');
}
function entityOfSlot(slot: number){ return slot === 0 ? G.player : G.bots[slot - 1]; }
function applyUpgrade(slot: number, u: Upgrade){
  G.owned[slot].push(u.name);
  if (u.id === 'echo'){
    const e = entityOfSlot(slot);
    G.echoRecs.push({slot, team: e.team, inputs: e.rec, stats: G.roundStats[slot], skill: G.skills[slot], start: e.spawn, num: G.echoRecs.filter(r => r.slot === slot).length + 1});
  } else u.apply?.(G.stats[slot]);
}
export function choose(i: number){
  if (!G || G.state !== 'pick') return;
  $('pick').classList.add('hidden');
  const mine = G.offer?.[i]; if (!mine) return;
  applyUpgrade(0, mine);
  let enemyPick: Upgrade | null = null;
  for (let sl = 1; sl < G.slots.length; sl++){
    const off = draw3(sl), bp = off.find(u => u.id === 'echo' && G.rng() < 0.6) || pick(G.rng, off);
    applyUpgrade(sl, bp); if (!enemyPick && G.slots[sl].team !== TEAM_P) enemyPick = bp;
  }
  G.lastPicks = [mine.name, enemyPick ? enemyPick.name : '-'];
  G.loop++; G.state = 'rewind'; G.rewindT = 100; emit(G, {type: 'rewind'});
}
