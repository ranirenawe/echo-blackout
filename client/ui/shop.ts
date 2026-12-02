/**
 * The shop page: one section per item type, every item with a picture.
 */
import { GUNS, GUN_ORDER, SKILLS, SKILL_ORDER } from '../../shared/config/arsenal';
import { SKINS, TRAILS } from '../../shared/config/cosmetics';
import { BOOST, GEM_PACKS } from '../../shared/config/items';
import { PROFILE } from '../core/profile';
import { canPay } from './common';
import { gunBars } from './pages';
import type { Currency } from '../../shared/types';

// ---------- shop: one section per item type, every item with a picture ----------
export function pageShop(){
  const P = PROFILE;
  const buy = (act: string, id: string, n: number, cur: Currency) => `<button class="buy" data-act="${act}" data-id="${id}" ${canPay(n, cur) ? '' : 'disabled'}>${n === 0 ? 'Free' : `<span class="${cur === 'gems' ? 'gemc' : 'coin'}">${n.toLocaleString()}</span>`}</button>`;
  const state = (owned: boolean, equipped: boolean) => equipped ? '<span class="own eq">Equipped</span>' : owned ? '<span class="own">Owned</span>' : null;
  const card = (pic: string, title: string, desc: string, extra: string, foot: string) => `<article class="item"><div class="pic">${pic}</div><div class="ib"><h4>${title}</h4><p>${desc}</p>${extra || ''}</div><div class="if">${foot}</div></article>`;
  const guns = GUN_ORDER.map(id => { const g = GUNS[id], own = P.guns.includes(id);
    return card(`<canvas class="sp" data-kind="gun" data-id="${id}" data-skin="${P.skin}"></canvas>`, g.name, g.desc, gunBars(g), state(own, P.gun === id) || buy('buy', id, g.price, 'coins')); }).join('');
  const skills = SKILL_ORDER.map(id => { const sk = SKILLS[id], own = P.skillsOwned.includes(id);
    return card(`<canvas class="sp" data-kind="skill" data-id="${id}" data-skin="${P.skin}" data-gun="${P.gun}" data-static="1"></canvas>`, sk.name, sk.desc,
      `<p class="meta">${sk.charges} charges${sk.regen ? ', recharges over time' : ' per round'}</p>`,
      `<button class="ghost demo" data-act="demo" data-id="${id}">▶ Preview</button>` + (state(own, P.skill === id) || buy('buyskill', id, sk.price, 'coins'))); }).join('');
  const outfits = SKINS.map(k => card(`<canvas class="pv" data-skin="${k.id}" data-gun="${P.gun}" data-size="120" data-stage="1"></canvas>`, k.name, k.desc, '',
      state(P.skins.includes(k.id), P.skin === k.id) || buy('skin', k.id, k.price, k.cur))).join('');
  const trails = TRAILS.filter(t => t.id !== 'none').map(t => card(`<canvas class="pv" data-skin="${P.skin}" data-gun="${P.gun}" data-trail="${t.id}" data-size="120" data-stage="1"></canvas>`, t.name, t.desc, '',
      state(P.trails.includes(t.id), P.trail === t.id) || buy('trail', t.id, t.price, t.cur))).join('');
  const gems = GEM_PACKS.map((g, i) => card(`<div class="icon gems">${'<i></i>'.repeat(Math.min(5, g.gems))}</div>`, `${g.gems} gem${g.gems > 1 ? 's' : ''}`, 'Trade coins for gems.', '', buy('gems', String(i), g.coins, 'coins'))).join('');
  const boost = card(`<div class="icon boost"><b>2×</b><span>XP</span></div>`, 'XP boost', `Double XP for your next ${BOOST.matches} matches.`, P.boost ? `<p class="meta">${P.boost} boosted matches left</p>` : '', buy('boost', 'xp', BOOST.gems, 'gems'));
  const sec = (title: string, note: string, items: string, cls = '') => `<section class="shopsec"><div class="shophead"><h2 class="sec-title">${title}</h2>${note ? `<p>${note}</p>` : ''}</div><div class="items ${cls}">${items}</div></section>`;
  return `<div class="shopcol">
    ${sec('Weapons', 'Every match starts with the gun you equip in Loadout.', guns)}
    ${sec('Skills', 'One skill per match, used with Q or right-click.', skills)}
    ${sec('Outfits', 'How you, your echoes and your bullets look.', outfits, 'four')}
    ${sec('Trails', 'Particles that follow you. In Blackout they only show when light is on you.', trails)}
    ${sec('Gems and boosts', 'You also get a gem every 10 levels. Real-money gems need a payment system, so that comes with the real game.', gems + boost)}
  </div>`;
}
