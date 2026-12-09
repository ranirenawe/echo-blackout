/**
 * The main menu ("hub"): tabs, button actions, and character previews.
 */
import { ambientStop, audioInit, sfxNow } from '../audio/sound';
import { skinLook } from '../../shared/config/cosmetics';
import { drawTrail, emitTrail, stepTrail } from '../render/cosmetics';
import { PROGRESS_ACTS, type ProgressAct } from '../../shared/progress';
import { applyProgress, syncSettings } from '../core/progressStore';
import { rename, session } from '../net/session';
import { findMatch } from './queue';
import { QUEUES } from '../../shared/config/queues';
import { RESET_GEMS } from '../../shared/config/skillTree';
import { $ } from '../core/dom';
import { PROFILE } from '../core/profile';
import { xpNeed } from '../../shared/stats';
import { clearMatch, startOfflineMatch } from '../game/controller';
import { releaseMouse } from '../input/pointer';
import { drawPerson } from '../render/entities';
import { pageLoadout, pagePlay } from './pages';
import { settingsHTML } from './settings';
import { pageShop } from './shop';
import { pageTree } from './treePage';
import type { Profile, TrailParticle } from '../../shared/types';

export let hubTab = 'play', inviteOpen = false;
let accountMsg = '';
const NAME_ERRORS: Record<string, string> = { bad_name: 'Use 3–16 letters, numbers or _ (and keep it friendly).', name_taken: 'Someone already has that name.', offline: 'Not connected to the game server.' };
const esc = (t: string) => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export function renderHub(){
  const P = PROFILE, need = xpNeed(P.level);
  const tabs = [['play', 'Play'], ['loadout', 'Loadout'], ['shop', 'Shop'], ['tree', 'Skill tree'], ['settings', 'Settings']];
  $('hubInner').innerHTML = `
  <header class="hubtop">
    <h1 class="wordmark">ECHO<span>//</span>BLACKOUT</h1>
    <nav class="nav">${tabs.map(([id, n]) => `<button class="${hubTab === id ? 'on' : ''}" data-act="tab" data-id="${id}">${n}${id === 'tree' && P.sp ? `<span class="pip">${P.sp}</span>` : ''}</button>`).join('')}</nav>
    <div class="wallet">
      <div class="lvl"><b>${P.level}</b><div><div class="xpbar"><i style="width:${Math.min(100, P.xp / need * 100)}%"></i></div><span class="mut" style="font-size:12px">${P.xp} / ${need} XP</span></div></div>
      <span class="coin">${P.coins.toLocaleString()}</span>
      <span class="gemc">${P.gems}</span>
      ${session.user ? `<button class="acct" data-act="tab" data-id="settings" title="Account">${esc(session.user.name)}<span>Guest</span></button>` : ''}
    </div>
  </header>
  <main class="page">${hubTab === 'shop' ? pageShop() : hubTab === 'tree' ? pageTree() : hubTab === 'loadout' ? pageLoadout() : hubTab === 'settings' ? `<div class="setpanel">${accountHTML()}<h2 class="sec-title">Settings</h2>${settingsHTML()}</div>` : pagePlay()}</main>`;
}
function accountHTML(){
  if (!session.user) return '';
  return `<h2 class="sec-title">Account</h2>
    <div class="setrow acctrow"><span>Name</span><input id="acctName" maxlength="16" value="${esc(session.user.name)}" autocomplete="off" spellcheck="false"><button class="ghost" data-act="rename">Save</button></div>
    <div class="mut sethint">${accountMsg ? esc(accountMsg) : 'You are playing as a guest: your progress is saved to this browser\'s account on the game server.'}</div>`;
}
export function showHub(){ ambientStop(); releaseMouse(); clearMatch(); $('end').classList.add('hidden'); renderHub(); $('hub').classList.remove('hidden'); }
const PV_TRAILS = new WeakMap<HTMLCanvasElement, TrailParticle[]>();
function drawPreviews(){
  document.querySelectorAll<HTMLCanvasElement>('canvas.pv').forEach(cv => {
    let tp = PV_TRAILS.get(cv); if (!tp){ tp = []; PV_TRAILS.set(cv, tp); }
    const tr = cv.dataset.trail; if (tr && tr !== 'none'){ for (let i = 0; i < 2; i++){ emitTrail(tp, 0, 0, tr); const q = tp[tp.length - 1]; q.y += 10; q.vy += 0.45; q.size *= 1.6; } stepTrail(tp); }
    const size = Number(cv.dataset.size), d = window.devicePixelRatio || 1;
    if (cv.dataset.px !== String(size * d)){ cv.dataset.px = String(size * d); cv.width = cv.height = size * d; cv.style.width = cv.style.height = size + 'px'; }
    const c = cv.getContext('2d')!; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    const k = size * d / 44; c.setTransform(k, 0, 0, k, 0, 0);
    if (cv.dataset.stage){
      const t = performance.now() / 1000, aim = -Math.PI/2 + Math.sin(t * 0.8) * 0.35;
      c.fillStyle = '#07080b'; c.fillRect(0, 0, 44, 44);
      c.strokeStyle = '#11141b'; c.lineWidth = 0.15; for (let i = 0; i <= 44; i += 4){ c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 44); c.moveTo(0, i); c.lineTo(44, i); c.stroke(); }
      const g = c.createRadialGradient(22, 30, 1, 22, 30, 30); g.addColorStop(0, 'rgba(255,246,200,.30)'); g.addColorStop(1, 'rgba(255,246,200,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(22, 30); c.arc(22, 30, 30, aim - 0.45, aim + 0.45); c.closePath(); c.fill();
      const h = c.createRadialGradient(22, 30, 0, 22, 30, 9); h.addColorStop(0, 'rgba(255,255,255,.10)'); h.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = h; c.beginPath(); c.arc(22, 30, 9, 0, Math.PI*2); c.fill();
      c.save(); c.translate(22, 24); c.scale(0.5, 0.5); drawTrail(c, tp); drawPerson(c, 0, 0, aim, skinLook(cv.dataset.skin ?? ''), cv.dataset.gun ?? 'pistol', t * 40, 0); c.restore();
      return;
    }
    c.fillStyle = '#14171d'; c.beginPath(); c.arc(22, 22, 21, 0, Math.PI*2); c.fill();
    if (tr){
      c.save(); c.translate(22, 16); c.scale(0.7, 0.7); drawTrail(c, tp); drawPerson(c, 0, 0, -Math.PI/2, skinLook(cv.dataset.skin ?? ''), cv.dataset.gun ?? 'pistol', performance.now() / 25, 0); c.restore();
    } else drawPerson(c, 19, 22, -Math.PI/2, skinLook(cv.dataset.skin ?? ''), cv.dataset.gun ?? 'pistol', performance.now() / 25, 0);
  });
}

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initHub(){
  $('hubInner').addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-act]'); if (!b || b.disabled) return;
    audioInit(); sfxNow('ui');
    if (b.dataset.act === 'demo'){
      const cv = b.closest('.item')!.querySelector<HTMLCanvasElement>('canvas.sp')!;
      if (cv.dataset.static){ delete cv.dataset.static; delete cv.dataset.drawn; cv.dataset.t0 = String(performance.now() / 1000); b.textContent = '■ Stop'; b.classList.add('on'); }
      else { cv.dataset.static = '1'; delete cv.dataset.drawn; b.textContent = '▶ Preview'; b.classList.remove('on'); }
      return;
    }
    const act = b.dataset.act ?? '', id = b.dataset.id ?? '', P = PROFILE;
    if (act === 'tab'){ hubTab = id; inviteOpen = false; }
    else if (act === 'invite') inviteOpen = !inviteOpen;
    else if (act === 'goshop') hubTab = 'shop';
    else if (act === 'mode'){ P.queue = id; syncSettings(); }
    else if (act === 'cat'){ P.cat = id as Profile['cat']; if (QUEUES[P.queue].cat !== id) P.queue = id === 'ranked' ? 'solo' : 'blackout'; syncSettings(); }
    else if ((PROGRESS_ACTS as readonly string[]).includes(act)){
      if (act === 'reset' && !b.dataset.confirm){ b.dataset.confirm = '1'; b.innerHTML = `Click again to spend ${RESET_GEMS} gems`; return; }
      // shows the change at once; online, the server's answer then replaces it (or undoes it)
      void applyProgress({act: act as ProgressAct, id: act === 'reset' ? '' : id}).then(renderHub);
    }
    else if (act === 'rename'){
      const name = ($('acctName') as HTMLInputElement).value.trim();
      void rename(name).then(err => { accountMsg = err ? NAME_ERRORS[err] ?? 'Could not change the name.' : 'Saved.'; renderHub(); });
      return;
    }
    else if (act === 'find'){ findMatch(P.queue); return; }
    else if (act === 'play'){ $('hub').classList.add('hidden'); startOfflineMatch(); return; }
    renderHub();
  });
  $('hub').addEventListener('pointermove', e => { const h = $('hub'); h.style.setProperty('--mx', e.clientX + 'px'); h.style.setProperty('--my', e.clientY + 'px'); });
  setInterval(() => { if (!$('hub').classList.contains('hidden')) drawPreviews(); }, 50);
}
