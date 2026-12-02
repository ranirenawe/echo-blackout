/**
 * Outfits (skins) and movement trails, plus the trail particle system shared by
 * the game and the menu previews.
 */
import type { Skin, Trail, TrailParticle } from '../types';
export const SKINS: Skin[] = [
  {id: 'cyan',    name: 'Agent',     suit: '#2c7fa6', accent: '#4fd1ff', hair: '#2a1d14', skin: '#e0b48c', hat: 'none',   price: 0,   cur: 'coins', desc: 'Standard field jacket'},
  {id: 'mint',    name: 'Medic',     suit: '#e3efe8', accent: '#5dffa0', hair: '#5a3a22', skin: '#c98e66', hat: 'cap',    price: 300, cur: 'coins', desc: 'White coat and a cap'},
  {id: 'soldier', name: 'Soldier',   suit: '#4b5d3a', accent: '#a6d45f', hair: '#222222', skin: '#d9a47c', hat: 'helmet', price: 450, cur: 'coins', desc: 'Camo and a combat helmet'},
  {id: 'gold',    name: 'Gold Suit', suit: '#b8921f', accent: '#ffcc4d', hair: '#111111', skin: '#8d5a3b', hat: 'none',   price: 600, cur: 'coins', desc: 'Dressed to win'},
  {id: 'violet',  name: 'Ninja',     suit: '#1d1a2b', accent: '#b98cff', hair: '#1d1a2b', skin: '#e0b48c', hat: 'mask',   price: 5,   cur: 'gems',  desc: 'Dark wrap and a face mask'},
  {id: 'white',   name: 'Ghost',     suit: '#d7deee', accent: '#f4f7ff', hair: '#d7deee', skin: '#f0d6c0', hat: 'hood',   price: 8,   cur: 'gems',  desc: 'Pale hooded cloak'},
  {id: 'prism',   name: 'Prism',     suit: 'prism',   accent: 'prism',   hair: '#ffffff', skin: '#e0b48c', hat: 'visor',  price: 15,  cur: 'gems',  desc: 'Color-shifting suit and visor'},
];
export const resolveColor = (c: string): string => c === 'prism' ? `hsl(${(performance.now() / 8) % 360},85%,60%)` : c;
export const skinLook = (id: string): Skin => SKINS.find(x => x.id === id) || SKINS[0];
export const skinColor = (id: string): string => resolveColor(skinLook(id).accent);
export const TRAILS: Trail[] = [
  {id: 'none',     name: 'None',     price: 0,   cur: 'coins', desc: 'No trail'},
  {id: 'embers',   name: 'Embers',   price: 250, cur: 'coins', desc: 'Glowing sparks drift off you'},
  {id: 'frost',    name: 'Frost',    price: 350, cur: 'coins', desc: 'Snowflakes fall behind you'},
  {id: 'toxic',    name: 'Toxic',    price: 400, cur: 'coins', desc: 'Green bubbles pop around you'},
  {id: 'stardust', name: 'Stardust', price: 6,   cur: 'gems',  desc: 'Gold twinkles'},
  {id: 'void',     name: 'Void',     price: 10,  cur: 'gems',  desc: 'Purple shadow wisps'},
  {id: 'rainbow',  name: 'Rainbow',  price: 15,  cur: 'gems',  desc: 'Every color, all the time'},
];
// trail particles: shared by the game and the menu previews
export function emitTrail(arr: TrailParticle[], x: number, y: number, style: string | undefined){
  if (!style || style === 'none') return;
  const r = Math.random, j = () => (r() - 0.5);
  const P: TrailParticle = {x: x + j() * 14, y: y + j() * 14, style, life: 40, max: 40, vx: j() * 0.4, vy: j() * 0.4, size: 1.6, seed: r() * 6, color: '#ffffff'};
  if (style === 'embers'){ P.vx = j() * 0.5; P.vy = -0.35 - r() * 0.45; P.color = r() < 0.5 ? '#ff9f43' : '#ffd27a'; }
  else if (style === 'frost'){ P.vy = 0.15 + r() * 0.25; P.life = P.max = 55; P.size = 2; P.color = '#d6f3ff'; }
  else if (style === 'toxic'){ P.size = 1.5 + r() * 2; P.life = P.max = 34; P.color = '#5dffa0'; }
  else if (style === 'stardust'){ P.life = P.max = 50; P.size = 1.3 + r(); P.color = r() < 0.5 ? '#ffe9a8' : '#ffffff'; }
  else if (style === 'void'){ P.size = 3 + r() * 3; P.life = P.max = 50; P.color = '#7a4fd6'; P.vx *= 0.5; P.vy *= 0.5; }
  else if (style === 'rainbow'){ P.color = `hsl(${(performance.now() / 4 + r() * 60) % 360},95%,65%)`; P.life = P.max = 36; P.size = 1.9; }
  arr.push(P);
  if (arr.length > 500) arr.splice(0, arr.length - 500);
}
export function stepTrail(arr: TrailParticle[]){
  for (const p of arr){ p.x += p.vx; p.y += p.vy; p.life--; if (p.style === 'void' || p.style === 'toxic') p.size += 0.06; }
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i].life <= 0) arr.splice(i, 1);
}
export function drawTrail(c: CanvasRenderingContext2D, arr: TrailParticle[]){
  const now = performance.now() / 1000;
  for (const p of arr){
    const a = p.life / p.max;
    if (p.style === 'void'){ c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * 0.35; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI*2); c.fill(); continue; }
    c.globalCompositeOperation = 'lighter';
    if (p.style === 'toxic'){ c.globalAlpha = a * 0.8; c.strokeStyle = p.color; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI*2); c.stroke(); continue; }
    if (p.style === 'frost'){ c.globalAlpha = a; c.strokeStyle = p.color; c.lineWidth = 0.7; const z = p.size;
      c.beginPath(); c.moveTo(p.x - z, p.y); c.lineTo(p.x + z, p.y); c.moveTo(p.x, p.y - z); c.lineTo(p.x, p.y + z); c.stroke(); continue; }
    c.globalAlpha = p.style === 'stardust' ? a * (0.4 + 0.6 * Math.abs(Math.sin(now * 6 + p.seed))) : a;
    c.fillStyle = p.color; c.beginPath(); c.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI*2); c.fill();
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
