/**
 * Menu pages: Play (mode select) and Loadout.
 */
import { GUNS, GUN_ORDER, SKILLS, SKILL_ORDER } from '../../shared/config/arsenal';
import { SKINS, TRAILS, skinLook } from '../../shared/config/cosmetics';
import { skinColor } from '../render/cosmetics';
import { QUEUES, TIER_COLOR, tierOf } from '../../shared/config/queues';
import { PROFILE } from '../core/profile';
import { buildStats } from '../../shared/stats';
import { SKILL_ICON, price } from './common';
import { inviteOpen } from './hub';
import { session } from '../net/session';
import type { Gun, RankedQueue } from '../../shared/types';

export function pagePlay(){
  const P = PROFILE, Q = QUEUES[P.queue];
  const net = session.status, live = net === 'online';
  const opp = net !== 'offline' ? (Q.map === 'arena' ? '4 players, everyone for themselves' : `${Q.size} vs ${Q.size}`) + '. Real players first, bots fill empty slots after 15 s'
    : Q.map === 'arena' ? 'You and 3 bots, everyone for themselves' : Q.size > 1 ? `${Q.size} vs ${Q.size}, bot teammates for now` : 'You against one bot';
  return `
  <div class="home">
    <section>
      <div class="cattabs">${[['casual', 'Casual'], ['ranked', 'Ranked']].map(([id, n]) => `<button class="${P.cat === id ? 'on' : ''}" data-act="cat" data-id="${id}">${n}</button>`).join('')}</div>
      <div class="modes">${Object.entries(QUEUES).filter(([, q]) => q.cat === P.cat).map(([id, q]) => { const t = q.cat === 'ranked' ? tierOf(P.rp[id as RankedQueue]) : null;
        return `<button class="mode${P.queue === id ? ' on' : ''}" data-act="mode" data-id="${id}">
          <span class="mtag">${q.cat === 'ranked' ? `${q.size} vs ${q.size}` : q.map === 'arena' ? 'Free-for-all, lights on' : '1 vs 1 in the dark'}</span>
          <b>${q.name}</b><span class="md">${q.desc}</span>
          ${t ? `<span class="rk" style="color:${TIER_COLOR[t.i]}">${t.name}, ${P.rp[id as RankedQueue]} RP</span><span class="rkbar"><i style="width:${t.i === 5 ? 100 : t.into}%;background:${TIER_COLOR[t.i]}"></i></span>` : ''}
        </button>`; }).join('')}</div>
      ${P.cat === 'ranked' ? `<p class="ranknote">Ranked is Blackout only. A win is +25 RP, a loss −18 RP, and every 100 RP moves you up a tier. ${net === 'offline' ? 'Duo and Squad open up for real friends once online play exists.' : 'Rank points only change when a real person is on the other team.'}</p>` : ''}
      <div class="playrow">
        ${net === 'offline' ? `<button class="bigbtn" data-act="play">Play ${Q.name}</button>`
          : `<button class="bigbtn" data-act="find" ${live ? '' : 'disabled'}>${live ? `Find match: ${Q.name}` : net === 'connecting' ? 'Connecting…' : 'Online unavailable'}</button>
             <button class="ghost" data-act="play">Practice vs bots</button>`}
        <button class="ghost" data-act="invite">Invite a friend</button>
      </div>
      ${net !== 'offline' ? `<p class="ranknote">${net === 'unavailable' ? 'The game server can\'t be reached right now. Practice works offline. ' : ''}Practice matches give no rewards; online matches do.</p>` : ''}
      ${inviteOpen ? `<p class="note" style="margin-top:14px">${net === 'offline'
        ? 'Playing with a friend needs the online game server. In this build everything runs in your browser, so for now you play against bots.'
        : 'Send a friend the game link. If you both press Find match on the same mode at the same time, you\'ll be matched together.'}</p>` : ''}
    </section>
    <aside class="side">
      <div class="sumcard">
        <canvas class="pv" data-skin="${P.skin}" data-gun="${P.gun}" data-trail="${P.trail}" data-size="200" data-stage="1"></canvas>
        <div class="who" style="color:${skinColor(P.skin)}">${skinLook(P.skin).name}</div>
        <div class="meta">${GUNS[P.gun].name} with ${SKILLS[P.skill].name}<br><span class="mut">${opp}</span></div>
        <button class="ghost" data-act="tab" data-id="loadout">Change loadout</button>
      </div>
      <details class="howto"><summary>How to play</summary>
        <p style="margin:10px 0"><kbd>WASD</kbd> move, <kbd>mouse</kbd> aim, <kbd>click</kbd> shoot, <kbd>Q</kbd> or <kbd>right-click</kbd> skill, <kbd>F</kbd> flashlight, <kbd>Shift</kbd> sneak, <kbd>Esc</kbd> pause, <kbd>M</kbd> mute.</p>
        <p style="margin:10px 0">The map is dark: you only see what your flashlight lights, and a lit flashlight or a muzzle flash gives you away. A kill ends the round. Most points after 5 loops wins.</p>
        <p style="margin:10px 0">After each round, pick an upgrade. The ECHO card brings your last run back as a ghost with a third of your HP and damage; once its replay ends it keeps fighting for you. Up to 3 per match.</p>
        <p style="margin:10px 0">Arena keeps the lights on: four players, respawns, first to 10 kills.</p>
      </details>
    </aside>
  </div>`;
}
export function gunBars(g: Gun){
  const v: [string, number][] = [['Damage', g.dmg * g.pellets / 110], ['Fire rate', (60 / g.cd) / 10], ['Range', g.life * g.speed / 1540], ['Stealth', 1 - g.flashR / 240]];
  return `<div class="bars">${v.map(([n, x]) => `<span>${n}</span><div class="bar"><i style="width:${Math.round(Math.max(0.06, Math.min(1, x)) * 100)}%"></i></div>`).join('')}</div>`;
}
export function pageLoadout(){
  const P = PROFILE, st = buildStats(P.nodes, P.gun), k = skinLook(P.skin);
  return `
  <div class="lo">
    <div class="stage">
      <canvas class="pv" data-skin="${P.skin}" data-gun="${P.gun}" data-trail="${P.trail}" data-size="300" data-stage="1"></canvas>
      <h2 style="color:${skinColor(P.skin)}">${k.name}</h2>
      <div class="sub">${GUNS[P.gun].name} · ${SKILL_ICON[P.skill]} ${SKILLS[P.skill].name}</div>
      <div class="kv">
        <span>Health</span><b>${st.hp}</b>
        <span>Damage</span><b>${Math.round(st.dmg)}${st.pellets > 1 ? ' ×' + st.pellets : ''}</b>
        <span>Fire rate</span><b>${(60 / st.cd).toFixed(1)}/s</b>
        <span>Move speed</span><b>${Math.round(st.speed / 3 * 100)}%</b>
        <span>Skill charges</span><b>${SKILLS[P.skill].charges + st.charges}</b>
      </div>
    </div>
    <div>
      <div class="sec"><h3>Outfit</h3>
        <div class="tiles">${SKINS.map(s => { const own = P.skins.includes(s.id);
          return `<button class="tile${P.skin === s.id ? ' on' : ''}${own ? '' : ' locked'}" data-act="${own ? 'equip' : 'goshop'}" data-id="${s.id}">
            ${own ? '' : `<span class="tag${s.cur === 'gems' ? ' g' : ''}">🔒 ${price(s.price, s.cur)}</span>`}
            <canvas class="pv" data-skin="${s.id}" data-gun="${P.gun}" data-size="64"></canvas><b>${s.name}</b><span>${s.desc}</span></button>`; }).join('')}</div>
      </div>
      <div class="sec"><h3>Trail <small>only visible when light falls on you in Blackout</small></h3>
        <div class="tiles">${TRAILS.map(t => { const own = P.trails.includes(t.id);
          return `<button class="tile${P.trail === t.id ? ' on' : ''}${own ? '' : ' locked'}" data-act="${own ? 'eqtrail' : 'goshop'}" data-id="${t.id}">
            ${own ? '' : `<span class="tag${t.cur === 'gems' ? ' g' : ''}">🔒 ${price(t.price, t.cur)}</span>`}
            <canvas class="pv" data-skin="${P.skin}" data-gun="${P.gun}" data-trail="${t.id}" data-size="64"></canvas><b>${t.name}</b><span>${t.desc}</span></button>`; }).join('')}</div>
      </div>
      <div class="sec"><h3>Weapon</h3>
        <div class="tiles" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">${GUN_ORDER.map(id => { const g = GUNS[id], own = P.guns.includes(id);
          return `<button class="tile wtile${P.gun === id ? ' on' : ''}${own ? '' : ' locked'}" data-act="${own ? 'gun' : 'goshop'}" data-id="${id}">
            ${own ? '' : `<span class="tag">🔒 ${price(g.price, 'coins')}</span>`}
            <b>${g.name}</b><span style="text-align:left">${g.desc}</span>${gunBars(g)}</button>`; }).join('')}</div>
      </div>
      <div class="sec"><h3>Skill <small>Q or right-click</small></h3>
        <div class="tiles" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${SKILL_ORDER.map(id => { const sk = SKILLS[id];
          const own = P.skillsOwned.includes(id);
          return `<button class="tile${P.skill === id ? ' on' : ''}${own ? '' : ' locked'}" data-act="${own ? 'skill' : 'goshop'}" data-id="${id}">
            ${own ? '' : `<span class="tag">🔒 ${price(sk.price, 'coins')}</span>`}
            <div class="skicon">${SKILL_ICON[id]}</div><b>${sk.name}</b><span>${sk.desc}</span>
            <span>${sk.charges + st.charges} charges${sk.regen ? ', recharges' : ' / round'}</span></button>`; }).join('')}</div>
      </div>
    </div>
  </div>`;
}
