// audio.js — all sound synthesised with WebAudio: prop engine, wind rush,
// ring chimes, landing thump, crash and UI clicks. No audio files, no network.

let ctx = null, master = null, engineOsc = null, engineGain = null;
let windGain = null, windFilter = null, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);

  // Engine: two detuned saws through a lowpass, pitch follows throttle.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 2;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 62;
  const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 31;
  const subGain = ctx.createGain(); subGain.gain.value = 0.5;
  engineOsc.connect(lp); sub.connect(subGain); subGain.connect(lp);
  lp.connect(engineGain); engineGain.connect(master);
  engineOsc.start(); sub.start();
  engineOsc._sub = sub; engineOsc._lp = lp;

  // Wind: looping filtered noise, gain follows airspeed.
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { // pinkish noise
    const white = Math.random() * 2 - 1;
    last = last * 0.94 + white * 0.06;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  src.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
  src.start();
}

/** Per-frame: engine pitch/volume from throttle, wind from airspeed. */
export function updateAudio(throttle, speed, flying) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const rpm = flying ? 48 + throttle * 88 : 0;
  engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.08);
  engineOsc._sub.frequency.setTargetAtTime(Math.max(15, rpm / 2), t, 0.08);
  engineOsc._lp.frequency.setTargetAtTime(300 + throttle * 700, t, 0.1);
  engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
  windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed * 0.0022) : 0, t, 0.15);
  windFilter.frequency.setTargetAtTime(420 + speed * 11, t, 0.2);
}

function tone(freq, dur, type = 'sine', vol = 0.18, delay = 0, slideTo = null) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  ring(combo = 0) { // lantern chime arpeggio, rises with combo
    const base = 659 * Math.pow(1.059, Math.min(combo, 6));
    tone(base, 0.5, 'sine', 0.2);
    tone(base * 1.5, 0.6, 'sine', 0.16, 0.07);
    tone(base * 2, 0.8, 'triangle', 0.14, 0.14);
  },
  click() { tone(880, 0.08, 'triangle', 0.1); },
  start() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.15, i * 0.09)); },
  land() {
    tone(90, 0.35, 'sine', 0.32, 0, 45);
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.7, 'triangle', 0.16, 0.12 + i * 0.11));
  },
  crash() {
    tone(160, 0.7, 'sawtooth', 0.26, 0, 38);
    tone(70, 0.9, 'sine', 0.34, 0.02, 30);
  },
  stallBeep() { tone(1180, 0.11, 'square', 0.05); },
  warn() { tone(440, 0.16, 'square', 0.07); tone(440, 0.16, 'square', 0.07, 0.2); },
};

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.8;
  return muted;
}
export const isMuted = () => muted;
