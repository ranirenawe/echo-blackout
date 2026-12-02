/**
 * The permanent skill tree: 4 branches; below each branch root the path forks
 * and the two sides are mutually exclusive.
 */
import type { TreeNode } from '../types';
// skill tree: 4 branches; below the first node of each branch the paths fork and you must choose one side
export const TREE: TreeNode[] = [
  {id: 'core', name: 'Awakened',      desc: '+10 max HP',                         p: null,  x: 3.5, y: 0, fx: {hp: 10}},
  {id: 'g1',  name: 'Steady Hands',   desc: '+8% damage',                         p: 'core', x: 0.5, y: 1, fx: {dmg: 0.08}},
  {id: 'g2a', name: 'Trigger Happy',  desc: '+10% fire rate',                     p: 'g1',  x: 0,   y: 2, fx: {rate: 0.10}},
  {id: 'g2b', name: 'Marksman',       desc: '+12% damage, half the spread',       p: 'g1',  x: 1,   y: 2, fx: {dmg: 0.12, spread: -0.5}},
  {id: 'g3a', name: 'Bullet Hose',    desc: '+15% fire rate',                     p: 'g2a', x: 0,   y: 3, fx: {rate: 0.15}},
  {id: 'g3b', name: 'Deadeye',        desc: '+20% bullet speed, +10% damage',     p: 'g2b', x: 1,   y: 3, fx: {bspeed: 0.2, dmg: 0.10}},
  {id: 'g4a', name: 'Overdrive',      desc: '+20% fire rate',                     p: 'g3a', x: 0,   y: 4, fx: {rate: 0.20}},
  {id: 'g4b', name: 'Headhunter',     desc: '+25% damage',                        p: 'g3b', x: 1,   y: 4, fx: {dmg: 0.25}},
  {id: 's1',  name: 'Quiet Hands',    desc: 'Muzzle flash 30% smaller',           p: 'core', x: 2.5, y: 1, fx: {flash: -0.3}},
  {id: 's2a', name: 'Night Eyes',     desc: 'See around you even with the light off', p: 's1', x: 2, y: 2, fx: {nv: true}},
  {id: 's2b', name: 'Ghost Beam',     desc: 'Enemies can’t see your flashlight beam', p: 's1', x: 3, y: 2, fx: {ghost: true}},
  {id: 's3a', name: 'Silent Killer',  desc: 'Muzzle flash 40% smaller',           p: 's2a', x: 2,   y: 3, fx: {flash: -0.4}},
  {id: 's3b', name: 'Phantom',        desc: 'Start every loop cloaked for 2s',    p: 's2b', x: 3,   y: 3, fx: {startCloak: true}},
  {id: 'c1',  name: 'Light Feet',     desc: '+6% move speed',                     p: 'core', x: 4.5, y: 1, fx: {speed: 0.06}},
  {id: 'c2a', name: 'Sprinter',       desc: '+8% move speed',                     p: 'c1',  x: 4,   y: 2, fx: {speed: 0.08}},
  {id: 'c2b', name: 'Wide Lens',      desc: 'Flashlight angle +25%',              p: 'c1',  x: 5,   y: 2, fx: {half: 0.25}},
  {id: 'c3a', name: 'Skill Master',   desc: '+1 skill charge',                    p: 'c2a', x: 4,   y: 3, fx: {charges: 1}},
  {id: 'c3b', name: 'Long Lens',      desc: 'Flashlight range +25%',              p: 'c2b', x: 5,   y: 3, fx: {range: 0.25}},
  {id: 'c4a', name: 'Overcharged',    desc: '+1 skill charge',                    p: 'c3a', x: 4,   y: 4, fx: {charges: 1}},
  {id: 'c4b', name: 'Floodlight',     desc: 'Range +15%, angle +15%',             p: 'c3b', x: 5,   y: 4, fx: {range: 0.15, half: 0.15}},
  {id: 't1',  name: 'Thick Skin',     desc: '+15 max HP',                         p: 'core', x: 6.5, y: 1, fx: {hp: 15}},
  {id: 't2a', name: 'Juggernaut',     desc: '+25 max HP',                         p: 't1',  x: 6,   y: 2, fx: {hp: 25}},
  {id: 't2b', name: 'Bulwark',        desc: 'Start every loop with a shield',     p: 't1',  x: 7,   y: 2, fx: {startShield: true}},
  {id: 't3a', name: 'Iron Will',      desc: '+25 max HP',                         p: 't2a', x: 6,   y: 3, fx: {hp: 25}},
  {id: 't3b', name: 'Second Wind',    desc: 'Heal slowly after 3s without being hit', p: 't2b', x: 7, y: 3, fx: {regen: true}},
];
export const NODE: Record<string, TreeNode> = Object.fromEntries(TREE.map(n => [n.id, n]));
export const BRANCHES: [string, number][] = [['Gunner', 0.5], ['Shadow', 2.5], ['Scout', 4.5], ['Tank', 6.5]];
/** True if the other side of this node's fork is already taken (forks are exclusive). */
export const siblingTaken = (n: TreeNode, nodes: string[]): boolean => !!n.p && n.p !== 'core' && TREE.some(m => m.p === n.p && m.id !== n.id && nodes.includes(m.id));
/** A node can be picked if its parent is owned and its fork sibling isn't. */
export const nodeAvailable = (n: TreeNode, nodes: string[]): boolean => !nodes.includes(n.id) && (n.p === null || nodes.includes(n.p)) && !siblingTaken(n, nodes);
export const RESET_GEMS = 50;
