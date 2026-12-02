/**
 * What a team can see: flashlights, night vision, flares and BLACKOUT zones.
 * Used by the bot AI (and, on the server, to decide what each player is sent).
 */
import { angDiff, los } from '../world/geometry';
import type { Actor, Game } from '../types';

/** True inside a BLACKOUT BOMB zone, where no light works. */
export const inZone = (g: Game, x: number, y: number) => g.zones.some(z => Math.hypot(z.x-x, z.y-y) < z.r);

/** Can any light, night-vision or flare on this team see the point (tx, ty)? Cached per tick per target. */
export function teamSees(g: Game, team: number, tx: number, ty: number, tgt?: Actor): boolean {
  if (tgt){ const key = team + ':' + tgt.id; if (g.seeTick === g.tick && g.seeCache?.has(key)) return g.seeCache.get(key)!;
    if (g.seeTick !== g.tick){ g.seeTick = g.tick; g.seeCache = new Map(); }
    const r = teamSeesRaw(g, team, tx, ty, tgt); g.seeCache!.set(key, r); return r; }
  return teamSeesRaw(g, team, tx, ty, tgt);
}
function teamSeesRaw(g: Game, team: number, tx: number, ty: number, tgt?: Actor){
  if (tgt && tgt.fx.cloak > 0 && tgt.flash === 0) return false;
  const hidden = inZone(g, tx, ty);
  const mates = [g.player, ...g.bots].filter(o => o.team === team);
  if (mates.some(o => o.alive && o.fx.flare > 0) && !hidden) return true;
  const srcs = [...mates, ...g.echoes.filter(e => e.team === team), ...g.decoys.filter(d => d.team === team)];
  for (const s of srcs){
    if (!s.alive) continue;
    const d = Math.hypot(tx-s.x, ty-s.y);
    if (d < Math.max(45, s.stats.nv) && los(g.world, s.x, s.y, tx, ty)) return true;
    if (hidden || !s.light || d > s.stats.range) continue;
    if (Math.abs(angDiff(Math.atan2(ty-s.y, tx-s.x), s.ang)) > s.stats.half) continue;
    if (los(g.world, s.x, s.y, tx, ty)) return true;
  }
  return false;
}
