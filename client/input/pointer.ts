/**
 * Mouse input with pointer lock, so aiming works like a real shooter.
 */
import { PROFILE } from '../core/profile';
import { G, skipReplay } from '../game/controller';
import { mouse, pressSkill, togglePause } from './keyboard';
import { cv } from '../render/canvas';

/** Leaves pointer lock (menus need a normal cursor). */
export function releaseMouse(){ if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
/** Locks the pointer to the canvas so the mouse can't leave the game window mid-fight. */
export function captureMouse(){ if (document.pointerLockElement === cv || !cv.requestPointerLock) return; try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initPointer(){
  cv.addEventListener('mousemove', e => { if (document.pointerLockElement !== cv){ mouse.cx = e.clientX; mouse.cy = e.clientY; } });
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== cv) return;
    mouse.cx = Math.max(0, Math.min(innerWidth, (mouse.cx ?? innerWidth/2) + e.movementX * PROFILE.sens));
    mouse.cy = Math.max(0, Math.min(innerHeight, (mouse.cy ?? innerHeight/2) + e.movementY * PROFILE.sens));
  });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G && G.state === 'play') togglePause(); });
  cv.addEventListener('mousedown', e => {
    if (G && G.state === 'replay'){ skipReplay(); return; }
    if (G && G.state === 'play') captureMouse();
    if (e.button === 2){ if (G && G.state === 'play') pressSkill(); }
    else mouse.down = true;
  });
  addEventListener('mouseup', e => { if (e.button !== 2) mouse.down = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
}
