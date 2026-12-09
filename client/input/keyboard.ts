/**
 * Keyboard input and the pause menu buttons; builds the player's Input each tick.
 */
import { setVolume, sfx } from '../audio/sound';
import { $ } from '../core/dom';
import { PROFILE } from '../core/profile';
import { syncSettings } from '../core/progressStore';
import { G, skipReplay, surrender } from '../game/controller';
import { chooseUpgrade } from '../game/controller';
import { captureMouse } from './pointer';
import { isOnline } from '../game/online';
import { vS, vX, vY } from '../render/camera';
import { settingsHTML } from '../ui/settings';
import { H, W } from '../render/view';
import type { Input } from '../../shared/types';

/** Keys currently held, by lower-case key name. */
export const keys: Record<string, boolean> = {};
/** Cursor: (cx, cy) in screen pixels, (x, y) in world space, updated every tick. */
export const mouse: { x: number; y: number; cx?: number; cy?: number; down: boolean } = {x: W/2, y: H/2, down: false};
export let lightsDebug = false, lightOn = true, skillPress = false;
export const setLightOn = (v: boolean) => { lightOn = v; };
export const pressSkill = () => { skillPress = true; };
export function togglePause(){
  if (isOnline()){                       // online matches keep running: Esc only opens the menu
    const p = $('pause'), open = p.classList.contains('hidden');
    if (open){ mouse.down = false; for (const k in keys) keys[k] = false; resetFF(); $('pauseSettings').innerHTML = settingsHTML(); p.classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock(); }
    else p.classList.add('hidden');
    return;
  }
  if (G.state === 'play'){ G.state = 'paused'; mouse.down = false; for (const k in keys) keys[k] = false; resetFF(); $('pauseSettings').innerHTML = settingsHTML(); $('pause').classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock(); }
  else if (G.state === 'paused'){ G.state = 'play'; $('pause').classList.add('hidden'); }
}
function resetFF(){ const b = $('ffBtn'); delete b.dataset.confirm; b.textContent = 'Surrender'; }
/** Reads the keyboard and mouse into this tick's Input for your character. */
export function playerInput(): Input {
  let mx = (keys.d?1:0) - (keys.a?1:0), my = (keys.s?1:0) - (keys.w?1:0);
  const l = Math.hypot(mx, my); if (l) { mx /= l; my /= l; }
  if (mouse.cx !== undefined){ mouse.x = (mouse.cx - vX) / vS; mouse.y = (mouse.cy! - vY) / vS; }
  const p = G.player, sk = skillPress; skillPress = false;
  return { mx, my, aim: Math.atan2(mouse.y - p.y, mouse.x - p.x), shoot: mouse.down, light: lightOn, skill: sk, tx: mouse.x, ty: mouse.y, sneak: !!keys.shift };
}

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initKeyboard(){
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement)?.closest?.('input:not([type=range]), textarea')) return;   // typing a name, not playing
    const k = e.key.toLowerCase(); keys[k] = true;
    if (e.repeat) return;
    if (k === 'escape' && G && (G.state === 'play' || G.state === 'paused' || isOnline())){ togglePause(); return; }
    if (import.meta.env.DEV && k === 'l') lightsDebug = !lightsDebug;   // dev-only: see the whole map
    if (k === 'q' && G && G.state === 'play') skillPress = true;
    if (k === 'f' && G && G.state === 'play' && G.mode !== 'arena'){ lightOn = !lightOn; sfx('click'); }
    if (k === 'm'){ PROFILE.muted = !PROFILE.muted; setVolume(); syncSettings(); }
    if (k === ' ' && G && G.state === 'replay'){ e.preventDefault(); skipReplay(); }
    if (G && G.state === 'pick' && '123'.includes(k)) chooseUpgrade(+k - 1);
  });
  addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  $('resumeBtn').onclick = () => { if (G && (G.state === 'paused' || isOnline())){ togglePause(); captureMouse(); } };
  
  $('ffBtn').onclick = () => {
    const b = $('ffBtn');
    if (!b.dataset.confirm){ b.dataset.confirm = '1'; b.textContent = 'Click again to surrender'; return; }
    $('pause').classList.add('hidden'); surrender();
  };
}
