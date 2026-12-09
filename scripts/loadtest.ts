/**
 * How many matches can one server process run? Starts N rooms whose seats are all
 * "silent players" (bots play them, but every seat still gets a fog-filtered
 * snapshot, which is the expensive part), runs one game second, and reports the
 * cost of one 60 Hz tick of all rooms together. The budget per tick is 16.7 ms.
 *
 *   npm run loadtest            # blackout 1v1 and squad 3v3
 */
import { manualClock } from '../server/game/clock';
import { assignSlots } from '../server/game/matchmaker';
import { Room, type Seat } from '../server/game/room';
import { newProfile } from '../shared/progress';

const BUDGET = 1000 / 60;

function measure(queue: string, seatsPerRoom: number, rooms: number): number {
  const clock = manualClock();
  for (let r = 0; r < rooms; r++){
    const slots = assignSlots(queue, seatsPerRoom);
    const seats: Seat[] = slots.map((slot, k) => ({ userId: `r${r}s${k}`, name: `P${k}`, slot, profile: newProfile(), send: m => { JSON.stringify(m); } }));
    new Room({ queue, seed: r + 1, seats, clock, onResult: () => {}, onClose: () => {} });
  }
  clock.advance(2000);                        // warm up (JIT)
  const t0 = performance.now();
  clock.advance(5000);                        // 300 ticks of every room
  return (performance.now() - t0) / 300;
}

for (const [queue, seats] of [['blackout', 2], ['squad', 6]] as const){
  console.log(`\n${queue} (${seats} players per match)`);
  let lastOk = 0;
  for (const n of [1, 5, 10, 20, 40, 80]){
    const ms = measure(queue, seats, n);
    console.log(`  ${String(n).padStart(3)} matches: ${ms.toFixed(2)} ms per tick ${ms <= BUDGET ? '' : '(over budget)'}`);
    if (ms <= BUDGET) lastOk = n; else break;
  }
  console.log(`  → fits at least ${lastOk} matches in one 16.7 ms tick`);
}
