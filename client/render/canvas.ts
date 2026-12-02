/**
 * The main canvas and the offscreen light layer, sized for the device pixel ratio.
 */
import { $ } from '../core/dom';
import { H, W } from '../../shared/world/walls';

/** The visible game canvas. */
export const cv = $('c') as HTMLCanvasElement, ctx = cv.getContext('2d')!;
/** Offscreen light layer: filled with darkness, then flashlight cones are cut out of it. */
export const lc = document.createElement('canvas'), lctx = lc.getContext('2d')!;
export let scale = 1, ox = 0, oy = 0, dpr = 1;
export function resize(){
  dpr = window.devicePixelRatio || 1;
  cv.width = lc.width = innerWidth * dpr; cv.height = lc.height = innerHeight * dpr;
  scale = Math.min(innerWidth / W, innerHeight / H);
  ox = (innerWidth - W*scale) / 2; oy = (innerHeight - H*scale) / 2;
}

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initCanvas(){
  addEventListener('resize', resize); resize();
}
