/**
 * Development-only test hooks (never included in production builds). Automated
 * Playwright playtests use them to drive matches tick by tick.
 */
import { R } from '../shared/config/constants';
import { PROFILE } from './core/profile';
import { G, newMatch } from './game/match';
import { tick } from './game/tick';
import { choose } from './game/upgrades';
import { inWall } from '../shared/world/geometry';
import { ALLWALLS, H, W } from '../shared/world/walls';

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initDebug(){
  window.__game = () => G;
  window.__dbg = {tick, choose, newMatch, inWall: (x: number, y: number) => inWall(x, y), walls: () => ALLWALLS, size: () => [W, H], R};   // test hook: lets automated playtests drive the game
  window.__profile = () => PROFILE;
}
