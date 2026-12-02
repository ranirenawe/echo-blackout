/**
 * One client-side tick: advance the simulation, then turn what happened into
 * sound and visuals for this screen.
 */
import { applyEvents, fx, stepFx } from './fx';
import { G } from './match';
import { tick } from './tick';

export function runTick(){
  if (!G) return;
  tick();
  if (!G) return;
  applyEvents(fx, G, G.events, G.player.id);
  G.events.length = 0;
  stepFx(fx, G);
}
