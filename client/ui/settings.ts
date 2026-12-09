/**
 * Settings panel, shared by the main menu and the in-game Esc menu.
 */
import { audioInit, setVolume } from '../audio/sound';
import { PROFILE } from '../core/profile';
import { syncSettings } from '../core/progressStore';

type Slider = 'vol' | 'sfxVol' | 'ambVol' | 'sens';
type Toggle = 'shake' | 'muted';
const pct = (v: number) => Math.round(v * 100) + '%';
const SET_FMT: Record<Slider, (v: number) => string> = {vol: pct, sfxVol: pct, ambVol: pct, sens: v => v.toFixed(2) + '×'};
export function settingsHTML(){
  const P = PROFILE, sl = (key: Slider, label: string, min: number, max: number, step: number) =>
    `<div class="setrow"><span>${label}</span><input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${P[key]}"><b data-out="${key}">${SET_FMT[key](P[key])}</b></div>`;
  return `<div class="settings">
    ${sl('vol', 'Master volume', 0, 1, 0.05)}
    ${sl('sfxVol', 'Effects', 0, 1, 0.05)}
    ${sl('ambVol', 'Ambient', 0, 1, 0.05)}
    ${sl('sens', 'Mouse sensitivity', 0.3, 2.5, 0.05)}
    <div class="setrow"><span>Screen shake</span><button class="ghost" data-settoggle="shake">${P.shake ? 'ON' : 'OFF'}</button><b></b></div>
    <div class="setrow"><span>Sound</span><button class="ghost" data-settoggle="muted">${P.muted ? 'MUTED' : 'ON'}</button><b class="mut" style="font-weight:400">M</b></div>
    <div class="mut sethint">Sensitivity applies while the game holds your mouse: click inside a match to capture it, Esc to release.</div>
  </div>`;
}

/** Wires up this module's DOM listeners. Called once from main.ts. */
export function initSettings(){
  document.addEventListener('input', e => {
    const el = e.target as HTMLInputElement, k = el.dataset?.set as Slider | undefined; if (!k) return;
    PROFILE[k] = +el.value; if (k === 'vol') PROFILE.muted = false;
    document.querySelectorAll(`[data-out="${k}"]`).forEach(o => o.textContent = SET_FMT[k](PROFILE[k]));
    audioInit(); setVolume(); syncSettings();
  });
  document.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-settoggle]'); if (!b) return;
    const k = b.dataset.settoggle as Toggle; PROFILE[k] = !PROFILE[k]; audioInit(); setVolume(); syncSettings();
    document.querySelectorAll(`[data-settoggle="${k}"]`).forEach(o => o.textContent = k === 'muted' ? (PROFILE.muted ? 'MUTED' : 'ON') : (PROFILE[k] ? 'ON' : 'OFF'));
  });
}
