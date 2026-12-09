/**
 * Entry point: wires up the DOM and runs the main loop.
 */
import { setInFrame, sfx } from './audio/sound';
import { TPS } from '../shared/config/constants';
import { $ } from './core/dom';
import { playAgain } from './game/controller';
import { runTick } from './game/controller';
import { setSound } from './game/fx';
import { render } from './render/scene';
import { renderHub, showHub } from './ui/hub';
import { initKeyboard } from './input/keyboard';
import { initPointer } from './input/pointer';
import { initCanvas } from './render/canvas';
import { initSettings } from './ui/settings';
import { initPreviews } from './ui/previews';
import { initHub } from './ui/hub';
import { initQueue } from './ui/queue';
import { startSession } from './net/session';
// fonts are bundled with the game (no requests to third-party font servers)
import '@fontsource/barlow/latin-400';
import '@fontsource/barlow/latin-500';
import '@fontsource/barlow/latin-600';
import '@fontsource/barlow/latin-700';
import '@fontsource/big-shoulders-display/latin-600';
import '@fontsource/big-shoulders-display/latin-700';
import '@fontsource/big-shoulders-display/latin-800';
import '@fontsource/big-shoulders-display/latin-900';
import './style.css';

// Fixed 60 Hz simulation, decoupled from the display refresh rate: the sim always advances in
// 1/TPS steps (so replays and echoes stay frame-rate independent) and rendering happens once per frame.
let acc = 0, last = performance.now();
function frame(now: number){
  acc += Math.min(0.25, (now - last) / 1000); last = now;   // cap catch-up after a background tab
  const pt0 = performance.now();
  setInFrame(true);
  while (acc >= 1/TPS){ runTick(); acc -= 1/TPS; }
  setInFrame(false);
  render();
  if (import.meta.env.DEV) window.__perf?.push(performance.now() - pt0);   // dev hook: time spent in our own code per frame
  requestAnimationFrame(frame);
}
setSound(sfx);
initCanvas(); initKeyboard(); initPointer(); initSettings(); initHub(); initPreviews();
if (import.meta.env.DEV) import('./debug').then(m => m.initDebug());
requestAnimationFrame(frame);
$('againBtn').onclick = playAgain;
$('menuBtn').onclick = showHub;
initQueue(showHub);
renderHub();
void startSession(renderHub);
