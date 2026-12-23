import type { SimEvent } from './events';
import type { Rng } from './rng';
import type { World } from './world/world';
// Shared types for the game's data tables and runtime state.

/** An axis-aligned wall rectangle: [x, y, width, height]. */
export type Rect = [number, number, number, number];
/** A wall edge used for ray casting: [x1, y1, x2, y2]. */
export type Seg = [number, number, number, number];
export interface Point { x: number; y: number; }
export interface Spawn extends Point { a: number; }
export type Currency = 'coins' | 'gems';

// ---------- data tables ----------
export interface Gun {
  name: string; price: number; desc: string;
  cd: number; dmg: number; speed: number; life: number; spread: number; pellets: number;
  flashR: number; flashT: number;
}
export interface Skill { name: string; price: number; charges: number; regen?: number; desc: string; }

export type NodeEffect = Partial<Record<'hp' | 'dmg' | 'rate' | 'speed' | 'range' | 'half' | 'charges' | 'spread' | 'bspeed' | 'flash', number>>
  & Partial<Record<'nv' | 'ghost' | 'startCloak' | 'startShield' | 'regen', boolean>>;
export interface TreeNode { id: string; name: string; desc: string; p: string | null; x: number; y: number; fx: NodeEffect; }

export interface Look { suit: string; accent: string; hair: string; skin: string; hat: string; }
export interface Skin extends Look { id: string; name: string; price: number; cur: Currency; desc: string; }
export interface Trail { id: string; name: string; price: number; cur: Currency; desc: string; }
export interface TrailParticle {
  x: number; y: number; vx: number; vy: number; style: string;
  life: number; max: number; size: number; seed: number; color: string;
}

/** A between-loop card. `apply` gets the tier being taken (1-4; default 1). */
export interface Upgrade { id: string; name: string; desc: string; apply?: (s: Stats, tier?: number) => void; }
export interface DropDef { id: string; name: string; tag: string; color: string; }
export interface MapDef { w: number; h: number; spawns: Spawn[]; spawnPool?: [number, number][]; drops: [number, number][]; walls: Rect[]; }
export interface Queue { cat: 'casual' | 'ranked'; map: string; size: number; name: string; desc: string; }
export type RankedQueue = 'solo' | 'duo' | 'squad';

// ---------- saved progress ----------
export interface Profile {
  xp: number; level: number; coins: number; gems: number; sp: number;
  nodes: string[]; guns: string[]; gun: string; skill: string; skillsOwned: string[];
  skins: string[]; skin: string; trails: string[]; trail: string;
  boost: number; mode: string; cat: 'casual' | 'ranked'; queue: string;
  rp: Record<RankedQueue, number>;
  vol: number; sfxVol: number; ambVol: number; sens: number; shake: boolean; muted: boolean;
}

/** Final per-player numbers after the skill tree, gun and round upgrades are applied. */
export interface Stats {
  speed: number; cd: number; half: number; range: number; hp: number;
  flashR: number; flashT: number; bspeed: number; dmg: number; pellets: number; spread: number; life: number;
  charges: number; gun: string; gunId: string;
  nv: number; ghost: boolean; startCloak: boolean; startShield: boolean; regen: boolean;
}

// ---------- match state ----------
/** One tick of input, from the keyboard/mouse, the bot AI, or an echo's recording. */
export interface Input {
  mx: number; my: number;        // movement direction, each -1..1
  aim: number;                   // facing angle in radians
  shoot: boolean; light: boolean; skill: boolean;
  tx?: number; ty?: number;      // cursor in world space (aims the BLACKOUT bomb)
  sneak?: boolean;               // Shift: walk silently
}

export interface AIState {
  lastSeen: Point | null; lastSeenT: number; wp: Point | null; strafe: number; lx: number; ly: number;
  heard?: boolean; side?: number;
}

/** Anything that is drawn as a person and can light or be seen: players, bots, echoes, decoys. */
export interface Actor {
  /** Unique within the match; events and caches refer to actors by id. */
  id: number;
  slot: number; team: number; name: string; look: Look | null;
  x: number; y: number; ang: number; hp: number; maxHp?: number; alive: boolean;
  stats: Stats; light: boolean; flash: number; shield: number; phaseT: number;
  /** Drop effects still running (ticks left): flare, multi, speed, cloak. */
  fx: Record<string, number>;
  isEcho?: boolean; isDecoy?: boolean; num?: number;
  /** Echo whose recording ran out and now fights with the bot AI. */
  auto?: boolean;
  walk?: number; hitT?: number; prot?: number;
  frozen?: boolean; label?: string;
}

/** A player, bot or echo: an Actor that takes input and is simulated every tick. */
export interface Entity extends Actor {
  isEcho: boolean;
  rec: Input[]; idx: number; skill: string; spawn: Spawn;
  cd: number; charges: number; regen: number; dashT: number; dx: number; dy: number;
  /** Recent positions, for the REWIND skill. */
  hist: [number, number][];
  ai?: AIState; trail?: string;
  moving?: boolean; sneak?: boolean;
  walk: number; stepAcc: number; hitT: number; lastHit: number;
  respawnT: number; prot: number;     // arena: respawn countdown and spawn protection
}

/** A DECOY: walks straight ahead with its light on for a few seconds. */
export interface Decoy extends Actor { isDecoy: true; dx: number; dy: number; t: number; }

export interface Bullet { x: number; y: number; vx: number; vy: number; life: number; owner: Entity; team: number; dmg: number; }
export interface RewindTrail { x1: number; y1: number; x2: number; y2: number; t: number; team: number; }
export interface Slot { team: number; name: string; look: Look | null; m?: number; }
export interface EchoRecord { slot: number; team: number; inputs: Input[]; stats: Stats; skill: string; start: Spawn; num: number; }

export type GameState = 'play' | 'pick' | 'replay' | 'rewind' | 'paused' | 'over';

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; drag: number;
  /** How it is drawn: a round ember (default), a streak, or a tumbling splinter. */
  kind?: 'spark' | 'shard'; rot?: number; spin?: number; }
export interface Ring { x: number; y: number; r: number; life: number; color: string; big?: boolean; }
export interface Corpse { x: number; y: number; ang: number; look: Look; gunId: string; vx: number; vy: number; spin: number; fall: number; t: number; }
export interface Decal { x: number; y: number; r: number; color: string; drops?: [number, number, number][]; }
export interface Popup { text: string; color: string; t: number; big?: boolean; mark?: boolean; }
export interface Toast { text: string; color: string; t: number; }
export interface Barrier extends Point { w: number; h: number; t: number; team: number; }
export interface Zone extends Point { r: number; t: number; }
export interface WorldDrop { x: number; y: number; d: DropDef; }
export interface PlannedDrop { t: number; d: DropDef; done: boolean; }

/** One recorded frame for the kill-cam replay: copies of what was drawn. */
export interface Snapshot {
  ents: Actor[]; bullets: Pick<Bullet, 'x' | 'y' | 'vx' | 'vy' | 'team'>[]; drops: WorldDrop[];
  barriers: Barrier[]; zones: Zone[];
}

export interface Game {
  world: World; rng: Rng;
  /** What happened since the events were last read (see shared/events.ts). */
  events: SimEvent[]; nextId: number;
  mode: string; queue: string; ranked: boolean; size: number; slots: Slot[]; names: string[];
  loop: number; tick: number; score: number[]; state: GameState; sudden: boolean; forfeit?: boolean;
  /** Stats from progression; roundStats also include this match's upgrade picks. */
  stats: Stats[]; roundStats: Stats[]; skills: string[]; owned: string[][];
  botLoad: { nodes: string[]; gun: string; skill: string }; slotTrails: string[]; arenaOrder: number[];
  /** Slots played by humans (offline: [0]). Every other slot is a bot. */
  humanSlots: number[];
  player: Entity; bots: Entity[]; bot: Entity; echoes: Entity[]; decoys: Decoy[]; echoRecs: EchoRecord[];
  roundSpawns: Spawn[];
  bullets: Bullet[]; barriers: Barrier[]; zones: Zone[]; drops: WorldDrop[]; dropPlan: PlannedDrop[]; dropNext: number;
  /** STASIS drop: per team, ticks that team's echoes stay frozen. */
  frozen: number[];
  kill: { victim: Actor; killer: Entity } | null; killT: number;
  snaps: Snapshot[]; replayPos: number; replayHold: number; rewindT: number;
  /** Pick phase: cards offered to each human slot, and the name each one picked. */
  offers: Record<number, Upgrade[]>; picked: Record<number, string>;
  lastPicks: string[] | null;
  // per-tick cache for "can this team see that point"
  seeCache?: Map<string, boolean>; seeTick?: number;
}
