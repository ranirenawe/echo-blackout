/**
 * Outfits (skins) and movement trails: names, colors and prices.
 */
import type { Skin, Trail } from '../types';
export const SKINS: Skin[] = [
  {id: 'cyan',    name: 'Agent',     suit: '#2c7fa6', accent: '#4fd1ff', hair: '#2a1d14', skin: '#e0b48c', hat: 'none',   price: 0,   cur: 'coins', desc: 'Standard field jacket'},
  {id: 'mint',    name: 'Medic',     suit: '#e3efe8', accent: '#5dffa0', hair: '#5a3a22', skin: '#c98e66', hat: 'cap',    price: 300, cur: 'coins', desc: 'White coat and a cap'},
  {id: 'soldier', name: 'Soldier',   suit: '#4b5d3a', accent: '#a6d45f', hair: '#222222', skin: '#d9a47c', hat: 'helmet', price: 450, cur: 'coins', desc: 'Camo and a combat helmet'},
  {id: 'gold',    name: 'Gold Suit', suit: '#b8921f', accent: '#ffcc4d', hair: '#111111', skin: '#8d5a3b', hat: 'none',   price: 600, cur: 'coins', desc: 'Dressed to win'},
  {id: 'violet',  name: 'Ninja',     suit: '#1d1a2b', accent: '#b98cff', hair: '#1d1a2b', skin: '#e0b48c', hat: 'mask',   price: 5,   cur: 'gems',  desc: 'Dark wrap and a face mask'},
  {id: 'white',   name: 'Ghost',     suit: '#d7deee', accent: '#f4f7ff', hair: '#d7deee', skin: '#f0d6c0', hat: 'hood',   price: 8,   cur: 'gems',  desc: 'Pale hooded cloak'},
  {id: 'prism',   name: 'Prism',     suit: 'prism',   accent: 'prism',   hair: '#ffffff', skin: '#e0b48c', hat: 'visor',  price: 15,  cur: 'gems',  desc: 'Color-shifting suit and visor'},
];
export const skinLook = (id: string): Skin => SKINS.find(x => x.id === id) || SKINS[0];
export const TRAILS: Trail[] = [
  {id: 'none',     name: 'None',     price: 0,   cur: 'coins', desc: 'No trail'},
  {id: 'embers',   name: 'Embers',   price: 250, cur: 'coins', desc: 'Glowing sparks drift off you'},
  {id: 'frost',    name: 'Frost',    price: 350, cur: 'coins', desc: 'Snowflakes fall behind you'},
  {id: 'toxic',    name: 'Toxic',    price: 400, cur: 'coins', desc: 'Green bubbles pop around you'},
  {id: 'stardust', name: 'Stardust', price: 6,   cur: 'gems',  desc: 'Gold twinkles'},
  {id: 'void',     name: 'Void',     price: 10,  cur: 'gems',  desc: 'Purple shadow wisps'},
  {id: 'rainbow',  name: 'Rainbow',  price: 15,  cur: 'gems',  desc: 'Every color, all the time'},
];
