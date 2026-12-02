/**
 * Development-only test hooks (never included in production builds). Automated
 * Playwright playtests use them to drive matches tick by tick.
 */
import { R } from '../shared/config/constants';
import { PROFILE } from './core/profile';
import { G, startOfflineMatch } from './game/controller';
import { runTick as tick } from './game/controller';
import { chooseUpgrade } from './game/controller';
import { inWall } from '../shared/world/geometry';

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initDebug(){
  window.__game = () => G;
  window.__dbg = {tick, choose: chooseUpgrade, newMatch: startOfflineMatch, inWall: (x: number, y: number) => inWall(G.world, x, y), walls: () => G.world.allWalls, size: () => [G.world.w, G.world.h], R};   // test hook: lets automated playtests drive the game
  window.__profile = () => PROFILE;
}
