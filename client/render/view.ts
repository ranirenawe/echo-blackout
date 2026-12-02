/**
 * Size of the map currently on screen (the menu uses the Blackout map's size).
 * Render and input code read these live bindings; the controller updates them per match.
 */
import type { World } from '../../shared/world/world';

export let W = 1280, H = 800;
export function setViewMap(world: World){ W = world.w; H = world.h; }
