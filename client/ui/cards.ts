/**
 * The upgrade cards shown between loops (offline and online). Each card is a small
 * top-down scene from the game that shows what the upgrade does: dashed = now, lit = after.
 */
import { UPGRADES } from '../../shared/config/items';
import { ECHO_SHARES, MAX_ECHOES, MAX_TIER, nextTier, tierLabel } from '../../shared/sim/upgrades';
import type { Stats } from '../../shared/types';

export interface CardInfo { id: string; name: string; desc: string }
export interface StatChange { from: string; to: string; unit: string }
const TILE = 40, TPS = 60;

/** What each upgrade measures, in units a player can picture (floor tiles, degrees). */
const MEASURE: Record<string, [unit: string, value: (s: Stats) => number, digits: number]> = {
  rapid: ['shots per second', s => TPS / s.cd, 1],
  wide: ['degrees wide', s => s.half * 360 / Math.PI, 0],
  long: ['tiles of light', s => s.range / TILE, 1],
  armor: ['HP', s => s.hp, 0],
  swift: ['tiles per second', s => s.speed * TPS / TILE, 1],
  silencer: ['tiles of flash', s => s.flashR / TILE, 2],
  velocity: ['tiles per second', s => s.bspeed * TPS / TILE, 0],
};
/** Your number before and after taking an upgrade at `tier`; null when it isn't a number of yours (ECHO). */
export function statChange(id: string, stats: Stats, tier = 1): StatChange | null {
  const m = MEASURE[id], u = UPGRADES.find(x => x.id === id);
  if (!m || !u?.apply) return null;
  const after = { ...stats }; u.apply(after, tier);
  return { from: m[1](stats).toFixed(m[2]), to: m[1](after).toFixed(m[2]), unit: m[0] };
}

const KIND: Record<string, string> = { wide: 'light', long: 'light', rapid: 'gun', velocity: 'gun', silencer: 'quiet', armor: 'body', swift: 'body', echo: 'echo' };

// ---------- pictures: 240 x 160, drawn in the card's own colour (currentColor) ----------
const person = (x: number, y: number, o = 1, ang = 0) => `<g transform="translate(${x} ${y}) rotate(${ang})" opacity="${o}">
  <ellipse cx="1" cy="0" rx="13" ry="16" fill="#000" opacity=".4"/>
  <rect x="10" y="-2.5" width="17" height="5" rx="1" fill="#59627a"/>
  <path d="M0 11 14 2M0-11 12-2" stroke="#3f8fb5" stroke-width="6" stroke-linecap="round"/>
  <ellipse rx="9" ry="15" fill="#3f8fb5" stroke="#0b1120" stroke-width="1.5"/>
  <circle cy="11" r="3.6" fill="#5ad8ff"/><circle cy="-11" r="3.6" fill="#5ad8ff"/>
  <circle cx="-1" r="7.5" fill="#e0b48c"/><path d="M-1-7.8a7.8 7.8 0 0 0 0 15.6z" fill="#2b2430"/></g>`;
const ghost = (x: number, y: number, o: number) => `<g transform="translate(${x} ${y})" opacity="${o}" fill="currentColor">
  <rect x="10" y="-2.5" width="17" height="5" rx="1"/><path d="M0 11 14 2M0-11 12-2" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><ellipse rx="9" ry="15"/></g>`;
const beam = (x: number, y: number, len: number, deg: number, attrs: string) => {
  const a = deg * Math.PI / 180, cx = Math.cos(a) * len, sy = Math.sin(a) * len;
  return `<path d="M${x} ${y}L${(x + cx).toFixed(1)} ${(y - sy).toFixed(1)}A${len} ${len} 0 0 1 ${(x + cx).toFixed(1)} ${(y + sy).toFixed(1)}Z" ${attrs}/>`;
};
const NOW = 'fill="none" stroke="#e8e6e1" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="4 4"';
const bullet = (x: number, y: number, tail: number) => `<path d="M${x - tail} ${y - .6}L${x} ${y - 2.6}V${y + 2.6}L${x - tail} ${y + .6}Z" fill="currentColor" opacity=".75"/><circle cx="${x}" cy="${y}" r="2.8" fill="#fff"/>`;
const flash = (x: number, y: number, s: number) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-3 16 0 0 3 6 11-1 5-6 9-4 0-6-9-1-5 6-11Z" fill="#fff3c4"/>`;
const svg = (id: string, body: string) => `<svg viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><radialGradient id="lit-${id}" gradientUnits="userSpaceOnUse" cx="52" cy="80" r="190"><stop offset="0" stop-color="currentColor" stop-opacity=".75"/><stop offset="1" stop-color="currentColor" stop-opacity=".08"/></radialGradient>
  <pattern id="floor-${id}" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#000" stroke-opacity=".55"/></pattern></defs>
  <rect width="240" height="160" class="floor"/><rect width="240" height="160" fill="url(#floor-${id})"/>${body}</svg>`;

export const CARD_ART: Record<string, string> = {
  wide: svg('wide', beam(52, 80, 230, 36, 'fill="url(#lit-wide)" class="grow"') + beam(52, 80, 160, 18, NOW) + person(46, 80)),
  long: svg('long', beam(44, 80, 184, 17, 'fill="url(#lit-long)" class="grow"') + beam(44, 80, 98, 17, NOW) + person(38, 80)),
  rapid: svg('rapid', flash(74, 80, 1.2) + [100, 128, 156, 184, 212].map(x => bullet(x, 80, 18)).join('') +
    `<path d="M70 106l-9 9M58 112l-11 6M74 118l-7 12" stroke="#d9a441" stroke-width="4" stroke-linecap="round"/>` + person(44, 80)),
  velocity: svg('velocity', `<path d="M92 56H176M112 104H190M84 118H140M120 42H200" stroke="currentColor" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/>` + bullet(214, 80, 136) + person(44, 80)),
  silencer: svg('silencer', `<circle cx="112" cy="80" r="62" ${NOW}/><circle cx="112" cy="80" r="31" fill="url(#lit-silencer)" class="grow"/>` + flash(98, 80, .8) + `<rect x="76" y="75" width="20" height="10" rx="2" fill="#8c94a8"/>` + person(62, 80)),
  armor: svg('armor', [0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a} 120 80)" d="M97 30Q120 20 143 30L138 43Q120 35 102 43Z" fill="currentColor" fill-opacity="${a % 120 ? .45 : .85}" stroke="currentColor"/>`).join('') + person(118, 80, 1)),
  swift: svg('swift', [[60, .14], [92, .26], [124, .42]].map(([x, o]) => ghost(x, 80, o)).join('') + `<path d="M24 50H88M14 80H40M24 110H96" stroke="currentColor" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>` + person(162, 80)),
  echo: svg('echo', `<circle cx="120" cy="80" r="56" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="2" stroke-dasharray="3 9" class="spin"/>
    <path d="M176 80A56 56 0 1 0 160 119" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M168 114l-10 7 1-13z" fill="currentColor"/>` + ghost(74, 46, .4) + ghost(74, 114, .65) + person(120, 80)),
};
/** What ECHO says at each tier. */
const echoText = (tier: number) => tier === 1 ? 'Your last run comes back every loop and fights beside you.'
  : tier <= MAX_ECHOES ? 'One more echo, and all of them get stronger.' : 'No new echo, but all three get stronger.';
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** The three buttons. `owned` is the names of the upgrades you already have; it decides each card's tier. */
export function cardsHTML(offers: CardInfo[], stats: Stats, owned: string[]): string {
  return offers.map((u, i) => {
    const tier = Math.min(MAX_TIER, nextTier(owned, u.name)), echo = u.id === 'echo';
    const c = echo ? { from: tier > 1 ? pct(ECHO_SHARES[tier - 2]) : '', to: pct(ECHO_SHARES[tier - 1]), unit: 'of your strength' } : statChange(u.id, stats, tier);
    const desc = echo ? echoText(tier) : UPGRADES.find(x => x.id === u.id)?.desc ?? u.desc;
    const foot = !c ? '' : c.from === c.to ? '<span class="unit">Already at the maximum</span>'
      : (c.from ? `<span class="from">${c.from}</span><svg class="to-arrow" viewBox="0 0 20 12" aria-hidden="true"><path d="M1 6h16M12 1l6 5-6 5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>` : '') + `<span class="to">${c.to}</span><span class="unit">${c.unit}</span>`;
    const embers = Array.from({ length: 4 + tier * 4 }, (_, k) => `<i style="--x:${(k * 61.8 % 100).toFixed(0)}%;--s:${(1.6 + k * 0.37 % 1.5).toFixed(2)}s;--w:${-(k * 0.43 % 3).toFixed(2)}s"></i>`).join('');
    return `<button class="up k-${KIND[u.id] ?? 'light'} t${tier}" data-i="${i}" style="--n:${i}" aria-label="${tierLabel(u.name, tier)}. ${desc}"><span class="aura"></span><span class="embers">${embers}</span><span class="tilt"><span class="edge"></span><span class="face">
      <span class="art">${CARD_ART[u.id] ?? ''}</span><kbd>${i + 1}</kbd>
      <span class="n">${tierLabel(u.name, tier)}</span><span class="d">${desc}</span><span class="stat">${foot}</span>
      <span class="tiers">${Array.from({ length: MAX_TIER }, (_, k) => `<i class="pip${k < tier - 1 ? ' on' : k === tier - 1 ? ' next' : ''}"></i>`).join('')}</span></span></span></button>`;
  }).join('');
}

// ---------- on screen ----------
const el = (id: string) => document.getElementById(id)!;
let closing: ReturnType<typeof setTimeout> | null = null;

/** Deals the cards and opens the pick screen. */
export function openCards(offers: CardInfo[], stats: Stats, owned: string[], choose: (i: number) => void){
  if (closing) clearTimeout(closing); closing = null;
  const box = el('cards');
  box.className = 'cards'; delete box.dataset.done;
  box.innerHTML = cardsHTML(offers, stats, owned);
  box.querySelectorAll<HTMLButtonElement>('.up').forEach(b => {
    b.onclick = () => choose(Number(b.dataset.i));
    b.onpointermove = e => {                                       // the cursor is the flashlight, and tilts the card
      const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      b.style.setProperty('--gx', `${x * 100}%`); b.style.setProperty('--gy', `${y * 100}%`);
      b.style.setProperty('--ry', `${(x - .5) * 14}deg`); b.style.setProperty('--rx', `${(.5 - y) * 10}deg`);
    };
    b.onpointerleave = () => { for (const v of ['--gx', '--gy', '--rx', '--ry']) b.style.removeProperty(v); };
  });
  el('pick').classList.remove('hidden', 'leaving');
}
/** Marks card `i` as taken: it lifts, the others fall back. */
export function markPicked(i: number){
  const box = el('cards'); box.classList.add('picked'); box.dataset.done = '1';
  box.querySelectorAll('.up').forEach((b, k) => b.classList.toggle('taken', k === i));
}
/** Closes the pick screen, with a short fade when `fade` is set. The game goes on underneath. */
export function closeCards(fade = false){
  const p = el('pick');
  if (p.classList.contains('hidden') || (fade && closing)) return;
  if (closing) clearTimeout(closing); closing = null;
  if (!fade){ p.classList.add('hidden'); p.classList.remove('leaving'); return; }
  p.classList.add('leaving');
  closing = setTimeout(() => { closing = null; p.classList.add('hidden'); p.classList.remove('leaving'); }, 520);
}
