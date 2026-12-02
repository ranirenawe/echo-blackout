/**
 * Camera that follows the player, with screen shake.
 */
import { G } from '../game/match';
import { dpr } from './canvas';
import { H, W } from '../../shared/world/walls';

let shx = 0, shy = 0;
export const setShake = (x: number, y: number) => { shx = x; shy = y; };
export let vS = 1, vX = 0, vY = 0;          // camera: world→screen scale and offset
export const ZOOM = 1.5, cam = {x: W/2, y: H/2};
/** Eases the camera toward (tx, ty); snap jumps straight there. */
export function updateCamera(tx: number, ty: number, snap?: boolean){
  vS = Math.min(innerWidth / 1280, innerHeight / 800) * (G && G.mode === 'arena' ? 1.15 : ZOOM);
  const k = snap ? 1 : 0.12;
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  const cx = cam.x, cy = cam.y;   // always centered on the target, even near the map edge
  vX = innerWidth/2 - cx * vS; vY = innerHeight/2 - cy * vS;
}
/** Sets a context's transform to world space (camera + screen shake + device pixel ratio). */
export const worldT = (c: CanvasRenderingContext2D) => c.setTransform(vS*dpr, 0, 0, vS*dpr, (vX + shx)*dpr, (vY + shy)*dpr);
