/**
 * Turning a loadout (skill-tree nodes + gun) into in-match stats, and picking bot loadouts.
 */
import { GUNS, GUN_ORDER, SKILL_ORDER } from './config/arsenal';
import { NODE, TREE, nodeAvailable } from './config/skillTree';
import { pick, type Rng } from './rng';
import type { Stats } from './types';

export const xpNeed = (l: number) => 80 + 40 * (l - 1);

/** Combines the gun's base numbers with every owned skill-tree node into final stats. */
export function buildStats(nodes: string[], gunId: string): Stats {
  const g = GUNS[gunId], sum: Record<string, number> = {hp: 0, dmg: 0, rate: 0, speed: 0, range: 0, half: 0, charges: 0, spread: 0, bspeed: 0, flash: 0}, fl: Record<string, boolean> = {};
  for (const id of nodes){ const n = NODE[id]; if (!n) continue; for (const [k, v] of Object.entries(n.fx)) if (typeof v === 'number') sum[k] += v; else fl[k] = !!v; }
  return { speed: 3 * (1 + sum.speed), cd: Math.max(4, Math.round(g.cd * (1 - sum.rate))),
           half: 0.45 * (1 + sum.half), range: 380 * (1 + sum.range), hp: 100 + sum.hp,
           flashR: g.flashR * Math.max(0.2, 1 + sum.flash), flashT: g.flashT, bspeed: g.speed * (1 + sum.bspeed), dmg: g.dmg * (1 + sum.dmg),
           pellets: g.pellets, spread: g.spread * (1 + sum.spread), life: g.life, charges: sum.charges, gun: g.name, gunId,
           nv: fl.nv ? 90 : 0, ghost: !!fl.ghost, startCloak: !!fl.startCloak, startShield: !!fl.startShield, regen: !!fl.regen };
}
// bots copy your real power (picks you've spent, how strong your gun is), not just your level number
export function botLoadout(rng: Rng, profile: { nodes: string[]; gun: string }){
  const nodes: string[] = [];
  for (let i = 0; i < profile.nodes.length; i++){ const av = TREE.filter(n => nodeAvailable(n, nodes)); if (!av.length) break; nodes.push(pick(rng, av).id); }
  const myPrice = GUNS[profile.gun].price;
  const pool = GUN_ORDER.filter(id => Math.abs(GUNS[id].price - myPrice) <= 110);
  return {nodes, gun: pick(rng, pool.length ? pool : [profile.gun]), skill: pick(rng, SKILL_ORDER)};
}
