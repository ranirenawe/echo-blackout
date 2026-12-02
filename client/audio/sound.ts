/**
 * All sound is synthesized at runtime with the Web Audio API (no audio files):
 * gunshots, footsteps and skills are noise bursts and oscillators, panned and
 * attenuated by distance from the listener.
 */
import { PROFILE } from '../core/profile';
import { G } from '../game/controller';
import { cam } from '../render/camera';

// Mix: every sound -> its own gain/panner -> FXG (effects) or AMBG (ambience) -> MASTER -> compressor -> speakers.
let AC: AudioContext | null = null, MASTER: GainNode | null = null, FXG: GainNode | null = null, AMBG: GainNode | null = null;
let NOISE: AudioBuffer | null = null, AMB: { g: GainNode; nodes: OscillatorNode[] } | null = null, inFrame = false;
type SfxOpts = { maxD?: number; vol?: number; gun?: string };
/** Sounds only play while a simulation frame runs (so fast-forwarded or replayed ticks stay quiet). */
export function setInFrame(v: boolean){ inFrame = v; }
/** Plays a one-off sound right now, e.g. a UI click. */
export function sfxNow(name: string, x?: number, y?: number, opt?: SfxOpts){ const prev = inFrame; inFrame = true; sfx(name, x, y, opt); inFrame = prev; }
export function audioInit(){
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    const ac = AC = new (window.AudioContext || (window as any).webkitAudioContext)() as AudioContext;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(AC.destination);
    const master = MASTER = ac.createGain(); master.gain.value = PROFILE.muted ? 0 : PROFILE.vol; master.connect(comp);
    FXG = ac.createGain(); FXG.gain.value = PROFILE.sfxVol; FXG.connect(master);
    AMBG = ac.createGain(); AMBG.gain.value = PROFILE.ambVol; AMBG.connect(master);
    NOISE = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { AC = null; }
}
export function setVolume(){ if (!AC || !MASTER || !FXG || !AMBG) return; const t = AC.currentTime; MASTER.gain.setTargetAtTime(PROFILE.muted ? 0 : PROFILE.vol, t, 0.05); FXG.gain.setTargetAtTime(PROFILE.sfxVol, t, 0.05); AMBG.gain.setTargetAtTime(PROFILE.ambVol, t, 0.05); }
// where a sound happens decides how loud it is and which ear it's in
function spatial(x: number | undefined, y: number | undefined, maxD = 900){
  if (x === undefined || !G) return {g: 1, pan: 0};
  const lx = G.player && G.player.alive ? G.player.x : cam.x, ly = G.player && G.player.alive ? G.player.y : cam.y;
  const d = Math.hypot(x - lx, (y ?? ly) - ly); if (d > maxD) return null;
  return {g: Math.pow(1 - d / maxD, 1.4), pan: Math.max(-1, Math.min(1, (x - lx) / 500))};
}
function out(ac: AudioContext, bus: GainNode, g: number, pan: number){
  const gn = ac.createGain(); gn.gain.value = g;
  if (ac.createStereoPanner){ const p = ac.createStereoPanner(); p.pan.value = pan; gn.connect(p); p.connect(bus); } else gn.connect(bus);
  return gn;
}
/** A filtered burst of white noise (gunshots, footsteps, impacts). */
function noiseHit(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number, sweepTo?: number){
  const ac = dest.context, src = ac.createBufferSource(); src.buffer = NOISE; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f); f.connect(g); g.connect(dest); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}
/** An oscillator with a pitch sweep from f0 to f1 (0 = no sweep) and a short envelope. */
function tone(dest: AudioNode, t: number, dur: number, type: OscillatorType, f0: number, f1: number, vol: number, attack = 0.004){
  const ac = dest.context, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
const now = (d: AudioNode) => d.context.currentTime;
const GUN_SFX: Record<string, (d: AudioNode) => void> = {
  pistol:   d => { noiseHit(d, now(d), 0.14, 'bandpass', 1700, 0.9, 0.9); tone(d, now(d), 0.09, 'sine', 160, 60, 0.6); },
  silenced: d => { noiseHit(d, now(d), 0.06, 'highpass', 3200, 0.7, 0.35); tone(d, now(d), 0.05, 'sine', 500, 200, 0.12); },
  smg:      d => { noiseHit(d, now(d), 0.07, 'bandpass', 2400, 1.1, 0.6); tone(d, now(d), 0.05, 'square', 180, 90, 0.15); },
  shotgun:  d => { noiseHit(d, now(d), 0.3, 'lowpass', 1400, 0.6, 1.1); tone(d, now(d), 0.22, 'sine', 110, 40, 0.9); },
  rifle:    d => { noiseHit(d, now(d), 0.12, 'bandpass', 1300, 1.0, 0.85); tone(d, now(d), 0.1, 'triangle', 140, 55, 0.5); },
  sniper:   d => { noiseHit(d, now(d), 0.55, 'lowpass', 1800, 0.5, 1.2, 300); tone(d, now(d), 0.4, 'sine', 90, 30, 1.0); noiseHit(d, now(d) + 0.05, 0.6, 'bandpass', 600, 0.5, 0.25); },
};
/** Plays a named sound effect, positioned in the world if (x, y) is given. */
export function sfx(name: string, x?: number, y?: number, opt: SfxOpts = {}){
  if (!AC || !FXG || !inFrame || PROFILE.muted) return;
  const sp = spatial(x, y, opt.maxD); if (!sp) return;
  const d = out(AC, FXG, sp.g * (opt.vol ?? 1), sp.pan), t = AC.currentTime;
  switch (name){
    case 'shot':    (GUN_SFX[opt.gun ?? 'pistol'] || GUN_SFX.pistol)(d); break;
    case 'step':    noiseHit(d, t, 0.045, 'lowpass', 500 + Math.random() * 300, 0.8, 0.5); break;
    case 'wall':    noiseHit(d, t, 0.05, 'bandpass', 2600 + Math.random() * 1200, 3, 0.35); break;
    case 'hit':     tone(d, t, 0.12, 'sine', 180, 55, 0.9); noiseHit(d, t, 0.08, 'lowpass', 900, 0.7, 0.6); break;
    case 'hurt':    tone(d, t, 0.18, 'sawtooth', 220, 90, 0.35); break;
    case 'shield':  tone(d, t, 0.25, 'triangle', 1400, 900, 0.4); tone(d, t, 0.25, 'sine', 2100, 1500, 0.2); break;
    case 'absorb':  tone(d, t, 0.18, 'sine', 1250, 1700, 0.25); break;
    case 'kill':    tone(d, t, 0.6, 'sine', 90, 28, 1.0); noiseHit(d, t, 0.5, 'lowpass', 700, 0.5, 0.8, 120); break;
    case 'killsting': tone(d, t, 0.16, 'square', 660, 0, 0.18); tone(d, t + 0.09, 0.26, 'square', 990, 0, 0.18); break;
    case 'death':   tone(d, t, 0.7, 'sawtooth', 300, 60, 0.3); break;
    case 'dash':    noiseHit(d, t, 0.25, 'bandpass', 500, 1.5, 0.6, 2400); break;
    case 'phase':   tone(d, t, 0.6, 'sine', 500, 1300, 0.25, 0.05); tone(d, t, 0.6, 'sine', 507, 1310, 0.2, 0.05); break;
    case 'rewind':  tone(d, t, 0.45, 'sawtooth', 1600, 250, 0.22); noiseHit(d, t, 0.4, 'bandpass', 3000, 2, 0.25, 400); break;
    case 'decoy':   tone(d, t, 0.12, 'square', 300, 600, 0.2); break;
    case 'pop':     noiseHit(d, t, 0.1, 'highpass', 1500, 0.7, 0.5); break;
    case 'blackout': tone(d, t, 0.9, 'sine', 70, 25, 0.9); noiseHit(d, t, 0.9, 'lowpass', 400, 0.6, 0.6, 60); break;
    case 'barrier': tone(d, t, 0.2, 'square', 220, 0, 0.25); tone(d, t + 0.03, 0.25, 'square', 330, 0, 0.2); noiseHit(d, t, 0.1, 'bandpass', 900, 2, 0.4); break;
    case 'drop':    [880, 1175, 1568].forEach((f, i) => tone(d, t + i * 0.08, 0.3, 'sine', f, 0, 0.18)); break;
    case 'pickup':  [660, 880, 1320].forEach((f, i) => tone(d, t + i * 0.05, 0.18, 'triangle', f, 0, 0.25)); break;
    case 'click':   noiseHit(d, t, 0.02, 'highpass', 4000, 0.7, 0.3); tone(d, t, 0.03, 'square', 1800, 0, 0.05); break;
    case 'ui':      tone(d, t, 0.05, 'triangle', 900, 1200, 0.15); break;
    case 'start':   tone(d, t, 0.12, 'square', 440, 0, 0.12); tone(d, t + 0.15, 0.22, 'square', 880, 0, 0.12); break;
    case 'rewindRound': tone(d, t, 1.2, 'sawtooth', 900, 80, 0.18, 0.05); noiseHit(d, t, 1.2, 'bandpass', 2500, 1.5, 0.2, 200); break;
    case 'spawn':   tone(d, t, 0.3, 'sine', 400, 900, 0.25, 0.02); break;
    case 'win':     [523, 659, 784, 1046].forEach((f, i) => tone(d, t + i * 0.12, 0.4, 'triangle', f, 0, 0.25)); break;
    case 'lose':    [392, 330, 262].forEach((f, i) => tone(d, t + i * 0.18, 0.45, 'triangle', f, 0, 0.25)); break;
  }
}
/** Starts the low drone that plays under a match. */
export function ambientStart(mode: string){
  ambientStop(); if (!AC || !AMBG) return;
  const ac = AC, g = ac.createGain(); g.gain.value = 0; g.connect(AMBG);
  g.gain.setTargetAtTime(mode === 'arena' ? 0.05 : 0.11, ac.currentTime, 1.2);
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = mode === 'arena' ? 500 : 220; f.connect(g);
  const oscs = [55, 55.7, 82.4].map(fr => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(); return o; });
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 90; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  AMB = {g, nodes: [...oscs, lfo]};
}
export function ambientStop(){ if (!AMB || !AC) return; const a = AMB; AMB = null; a.g.gain.setTargetAtTime(0, AC.currentTime, 0.4); setTimeout(() => a.nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 1500); }
