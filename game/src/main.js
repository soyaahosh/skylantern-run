// main.js — Skylantern Run game loop and state machine.
// Fly a lantern-laden prop plane through glowing rings over a seeded island
// archipelago, against the clock and the wind, then land on the destination
// runway. Three courses (dawn coast, snow crossing, dusk desert), stall and
// crash modelling, pause, scoring with combos, and deterministic ?shot=
// poses for screenshots. Rendering lives in render.js / plane.js.

import { COURSES, RUNWAYS, heightAt } from './world.js';
import { W, H, drawScene } from './render.js';
import { drawPlane, drawHUD } from './plane.js';
import { initInput, readControls, takePresses } from './input.js';
import { initAudio, updateAudio, sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot'); // start | play | ring | land (screenshot poses)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const st = {
  mode: 'title', // title | play | pause | complete | over
  time: 0, elapsed: 0, day: 0.3,
  courseIndex: 0, course: COURSES[0], ringIndex: 0,
  score: 0, combo: 0, timeLeft: COURSES[0].par,
  windDir: 0.8, windSpeed: 3, stalling: false, muted: false,
  banner: null, endReason: '', landingGrade: '', shot: Boolean(shot),
  plane: { x: -900, y: 330, z: -1500, heading: 0.45, pitch: 0.02, roll: 0.16, speed: 50, throttle: 0.72, vy: 0 },
  _prevRingDot: null, _stallBeepAt: 0, _shake: 0,
};

function banner(text, sub = '', secs = 2.4) {
  st.banner = { text, sub, until: st.time + secs };
}

function startCourse(index) {
  st.courseIndex = index;
  st.course = COURSES[index];
  st.ringIndex = 0;
  st.score = 0; st.combo = 0; st.elapsed = 0;
  st.timeLeft = st.course.par;
  st.day = st.course.day;
  st.windSpeed = st.course.wind;
  st.windDir = 0.6 + index * 1.15;
  const s = st.course.start;
  st.plane = { x: s.x, y: s.y, z: s.z, heading: s.heading, pitch: 0.01, roll: 0, speed: 48, throttle: 0.72, vy: 0 };
  st._prevRingDot = null;
  st.mode = 'play';
  banner(st.course.name, st.course.brief, 3.6);
  statusEl.textContent = `${st.course.name}. ${st.course.brief}`;
  sfx.start();
}

function endRun(mode, reason) {
  st.mode = mode;
  st.endReason = reason;
  if (mode === 'complete') {
    const timeBonus = Math.round(st.timeLeft) * 12;
    st.score += timeBonus;
    st.landingGrade = st._touchdownVy > -2.2 ? 'Feather landing' : st._touchdownVy > -4.2 ? 'Smooth landing' : 'Firm landing';
    banner('COURSE COMPLETE', `${st.landingGrade} · time bonus +${timeBonus}`, 4);
    sfx.land();
  } else {
    sfx.crash();
    st._shake = 1;
  }
  statusEl.textContent = reason;
  try {
    const best = Number(localStorage.getItem('skylantern-best') || 0);
    if (st.score > best) localStorage.setItem('skylantern-best', String(st.score));
  } catch { /* storage unavailable: play on */ }
}

// ---- flight model -----------------------------------------------------------
function updateFlight(dt) {
  const p = st.plane;
  const ctl = readControls();

  p.throttle = clamp(p.throttle + ctl.throttle * dt * 0.55, 0, 1);
  // Roll and pitch ease toward the controls; the plane self-levels gently.
  const targetRoll = ctl.roll * 0.98;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  const targetPitch = ctl.pitch * 0.42;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6);

  // Airspeed: engine pulls toward throttle speed, gravity trades height.
  const engineSpeed = 15 + p.throttle * 57;
  p.speed += (engineSpeed - p.speed) * dt * 0.22;
  p.speed -= Math.sin(p.pitch) * 10.5 * dt;
  p.speed = clamp(p.speed, 9, 82);

  // Stall: too slow with the nose up — buffet, nose drops, sink builds.
  st.stalling = p.speed < 25 && p.pitch > 0.05 || p.speed < 19;
  if (st.stalling) {
    p.pitch -= dt * 0.55;
    if (st.time > st._stallBeepAt) { sfx.stallBeep(); st._stallBeepAt = st.time + 0.55; }
  }

  // Coordinated turn from bank, plus a touch of rudder yaw.
  const turn = clamp(Math.tan(p.roll) * 9.81 / Math.max(p.speed, 18), -0.85, 0.85);
  p.heading += (turn + ctl.rudder * 0.16) * dt;

  p.vy = Math.sin(p.pitch) * p.speed - (st.stalling ? 7.5 : 0);
  const ground = heightAt(p.x, p.z);
  // Ground effect cushion in the last metres.
  if (p.y - ground < 14 && p.vy < 0) p.vy *= 0.72;

  const cp = Math.cos(p.pitch);
  p.x += (Math.sin(p.heading) * cp * p.speed + Math.sin(st.windDir) * st.windSpeed) * dt;
  p.z += (Math.cos(p.heading) * cp * p.speed + Math.cos(st.windDir) * st.windSpeed) * dt;
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 1500);
  // Soft world edge: nudge the nose back toward the archipelago.
  const rr = Math.hypot(p.x, p.z);
  if (rr > 7600) {
    const home = Math.atan2(-p.x, -p.z);
    p.heading += angDiff(home, p.heading) * dt * 0.5;
    if (!st.banner || st.time > st.banner.until) banner('Turn back', 'The lantern route stays over the islands', 2);
  }
  checkRing();
  checkGround(ground);
}

function checkRing() {
  const rings = st.course.rings;
  if (st.ringIndex >= rings.length) return;
  const r = rings[st.ringIndex];
  const p = st.plane;
  // Signed distance along the ring's facing axis; crossing zero inside the
  // hoop (radial distance < radius) counts as threading it.
  const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
  const dot = (p.x - r.x) * fx + (p.z - r.z) * fz;
  const radial = Math.hypot((p.x - r.x) - fx * dot, p.y - r.y, (p.z - r.z) - fz * dot);
  const crossed = st._prevRingDot !== null && Math.sign(dot) !== Math.sign(st._prevRingDot);
  if ((crossed && radial < r.r) || Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) < 15) {
    st.combo += 1;
    const points = 400 + st.combo * 100 + Math.round(clamp(1 - radial / r.r, 0, 1) * 200);
    st.score += points;
    st.timeLeft += 6;
    st.ringIndex += 1;
    st._prevRingDot = null;
    sfx.ring(st.combo);
    if (st.ringIndex >= rings.length) {
      banner('ALL RINGS CLEAR!', `Land at ${RUNWAYS[st.course.runway].name} — follow the gold beacon`, 3.4);
    } else {
      banner(`RING ${st.ringIndex} CLEAR  +${points}`, radial < r.r * 0.4 ? 'Dead centre — beautiful flying' : '+6 seconds', 2.2);
    }
    statusEl.textContent = `Ring ${st.ringIndex} of ${rings.length} clear. Score ${st.score}.`;
  } else {
    if (crossed && radial < r.r * 1.7) { // near miss breaks the combo
      st.combo = 0;
      banner('So close!', 'That one slipped past the wingtip', 1.8);
      sfx.warn();
    }
    st._prevRingDot = dot;
  }
}

function checkGround(ground) {
  const p = st.plane;
  const surface = Math.max(ground, 0);
  if (p.y > surface + 3.2) return;
  // On a runway? (rectangle test in runway-local coordinates)
  for (const rw of RUNWAYS) {
    const dx = p.x - rw.x, dz = p.z - rw.z;
    const s = Math.sin(rw.heading), c = Math.cos(rw.heading);
    const along = dx * s + dz * c, across = dx * c - dz * s;
    if (Math.abs(along) < rw.len / 2 && Math.abs(across) < rw.wid / 2 + 4 && p.y < rw.alt + 9) {
      const aligned = Math.abs(angDiff(p.heading, rw.heading)) < 0.38
        || Math.abs(angDiff(p.heading, rw.heading + Math.PI)) < 0.38;
      if (aligned && p.speed < 46 && p.vy > -6.5) {
        st._touchdownVy = p.vy;
        p.y = rw.alt + 3.2;
        if (st.ringIndex >= st.course.rings.length && RUNWAYS[st.course.runway] === rw) {
          endRun('complete', `Landed at ${rw.name}. Course complete with ${st.score} points.`);
        } else {
          // Touch-and-go at the wrong strip: roll, then lift away again.
          p.speed = Math.max(p.speed, 34);
          p.pitch = 0.16;
          banner(`Touch-and-go at ${rw.name}`, st.ringIndex < st.course.rings.length ? 'Rings first, then the gold beacon' : 'Wrong strip — follow the beacon', 2.6);
          sfx.click();
        }
        return;
      }
      endRun('over', aligned ? 'Came in too hot and ran off the strip.' : 'Touched down across the runway and slewed into the grass.');
      return;
    }
  }
  endRun('over', ground <= 0
    ? 'Ditched in the sea. The lanterns went out with a hiss.'
    : 'Clipped the terrain. The hillside wins this round.');
}

// ---- overlays ---------------------------------------------------------------
function dim(ctx2, alpha = 0.34) {
  ctx2.fillStyle = `rgba(8,16,34,${alpha})`;
  ctx2.fillRect(0, 0, W, H);
}
function titleText(ctx2, text, y, size, color, weight = 900, spacing = 0) {
  ctx2.save();
  ctx2.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx2.textAlign = 'center';
  if (spacing) ctx2.letterSpacing = `${spacing}px`;
  ctx2.lineWidth = size / 7; ctx2.strokeStyle = 'rgba(24,28,52,0.72)';
  ctx2.strokeText(text, W / 2, y);
  ctx2.fillStyle = color; ctx2.fillText(text, W / 2, y);
  ctx2.restore();
}
function bodyText(ctx2, text, y, size = 19, color = '#fff3da', weight = 600) {
  ctx2.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx2.textAlign = 'center';
  ctx2.lineWidth = 4; ctx2.strokeStyle = 'rgba(16,24,44,0.66)';
  ctx2.strokeText(text, W / 2, y);
  ctx2.fillStyle = color; ctx2.fillText(text, W / 2, y);
}

function drawTitle() {
  dim(ctx, 0.16);
  // Lantern string across the top.
  for (let i = 0; i < 13; i++) {
    const x = 70 + i * 95, y = 52 + Math.sin(i * 1.3) * 14 + Math.sin(st.time * 1.6 + i) * 3;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 42);
    g.addColorStop(0, 'rgba(255,226,150,0.95)'); g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i % 3 ? '#ffb84d' : '#ff8a5c';
    ctx.beginPath(); ctx.ellipse(x, y, 13, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,80,30,0.6)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(x, y, 6, 16, 0, 0, Math.PI * 2); ctx.stroke();
  }
  titleText(ctx, 'SKYLANTERN RUN', 196, 92, '#ffe2a0', 900, 3);
  bodyText(ctx, 'Thread the glowing rings over the archipelago · beat the clock · land the lanterns', 238, 20, '#eaf6ff');
  // Course cards.
  COURSES.forEach((c, i) => {
    const x = W / 2 - 468 + i * 318, y = 292, w = 292, h = 150;
    const selected = i === st.courseIndex;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16);
    ctx.fillStyle = selected ? 'rgba(64,44,20,0.78)' : 'rgba(10,22,42,0.66)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffc44d' : 'rgba(255,205,120,0.4)';
    ctx.lineWidth = selected ? 3 : 1.6; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffc44d'; ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText(`${i + 1}`, x + 20, y + 38);
    ctx.fillStyle = '#fff3da'; ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(c.name.split('· ')[1], x + 48, y + 38);
    ctx.font = '600 14.5px system-ui, sans-serif'; ctx.fillStyle = 'rgba(234,246,255,0.92)';
    wrapText(c.brief, x + 20, y + 68, w - 40, 20);
    ctx.fillStyle = 'rgba(255,225,170,0.9)'; ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(`${c.rings.length} rings · par ${Math.floor(c.par / 60)}:${String(c.par % 60).padStart(2, '0')} · wind ${Math.round(c.wind * 1.94)} kt`, x + 20, y + h - 18);
  });
  const pulse = 0.72 + 0.28 * Math.sin(st.time * 3.2);
  ctx.save(); ctx.globalAlpha = pulse;
  bodyText(ctx, 'Press 1 · 2 · 3 to choose — ENTER to take off', 498, 26, '#ffd98a', 800);
  ctx.restore();
  bodyText(ctx, '↑↓ / W S pitch    ←→ / A D roll    Q E rudder    Shift / Ctrl throttle    hold mouse to steer', 538, 17, '#eaf6ff');
  bodyText(ctx, 'P pause · M mute · R restart course', 566, 16, 'rgba(234,246,255,0.85)');
  let best = 0;
  try { best = Number(localStorage.getItem('skylantern-best') || 0); } catch { /* ignore */ }
  if (best > 0) bodyText(ctx, `Best score ★ ${best}`, 632, 17, '#ffc44d', 800);
}

function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy); line = word; yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawEndScreen() {
  dim(ctx, 0.42);
  const won = st.mode === 'complete';
  titleText(ctx, won ? 'LANTERNS DELIVERED' : 'FLIGHT OVER', 250, 72, won ? '#ffe2a0' : '#ffb59d');
  bodyText(ctx, st.endReason, 304, 21, '#eaf6ff');
  if (won) bodyText(ctx, st.landingGrade, 340, 19, '#9fe8b8', 800);
  bodyText(ctx, `Score  ★ ${st.score}`, 412, 44, '#ffd98a', 900);
  const mins = Math.floor(st.elapsed / 60), secs = Math.floor(st.elapsed % 60);
  bodyText(ctx, `${st.course.name} · rings ${st.ringIndex}/${st.course.rings.length} · time ${mins}:${String(secs).padStart(2, '0')}`, 458, 19, '#eaf6ff');
  const next = st.courseIndex < COURSES.length - 1;
  bodyText(ctx, won && next ? 'ENTER next course · R fly again · ESC title' : 'ENTER / R fly again · ESC title', 540, 22, '#ffd98a', 800);
}

function drawPause() {
  dim(ctx, 0.45);
  titleText(ctx, 'PAUSED', 330, 64, '#ffe2a0');
  bodyText(ctx, 'P or ESC to resume · R restart course · M mute', 392, 20, '#eaf6ff');
}

// ---- screenshot poses (deterministic, seeded scenes) ------------------------
function applyShot() {
  st.time = 12.34;
  const poses = {
    start: () => {
      st.mode = 'title'; st.courseIndex = 0; st.course = COURSES[0];
      st.day = 0.30; st.windSpeed = 3; st.windDir = 0.8;
      st.plane = { x: -980, y: 330, z: -1450, heading: 0.52, pitch: 0.02, roll: 0.22, speed: 52, throttle: 0.78, vy: 0.6 };
      st.score = 0; st.timeLeft = COURSES[0].par; st.ringIndex = 0;
    },
    play: () => {
      st.mode = 'play'; st.courseIndex = 0; st.course = COURSES[0];
      st.day = 0.34; st.windSpeed = 3; st.windDir = 0.8;
      st.plane = { x: 282, y: 350, z: -175, heading: 0.40, pitch: 0.03, roll: 0.30, speed: 54, throttle: 0.8, vy: 1.1 };
      st.score = 900; st.timeLeft = 118; st.ringIndex = 1; st.elapsed = 32;
      banner('RING 1 CLEAR  +900', 'Dead centre — beautiful flying', 99);
    },
    ring: () => {
      st.mode = 'play'; st.courseIndex = 1; st.course = COURSES[1];
      st.day = 0.52; st.windSpeed = 6; st.windDir = 1.75;
      st.plane = { x: 1448, y: 672, z: 2418, heading: 0.92, pitch: 0.06, roll: -0.42, speed: 58, throttle: 0.88, vy: 1.7 };
      st.score = 2700; st.timeLeft = 96; st.ringIndex = 3; st.elapsed = 114;
    },
    land: () => {
      st.mode = 'play'; st.courseIndex = 2; st.course = COURSES[2];
      st.day = 0.84; st.windSpeed = 8; st.windDir = 2.9;
      const rw = RUNWAYS[2];
      const back = 520;
      st.plane = {
        x: rw.x - Math.sin(rw.heading) * back, y: rw.alt + 80,
        z: rw.z - Math.cos(rw.heading) * back,
        heading: rw.heading, pitch: -0.085, roll: 0.05, speed: 35, throttle: 0.38, vy: -1.9,
      };
      st.score = 4300; st.timeLeft = 41; st.ringIndex = COURSES[2].rings.length; st.elapsed = 199;
      banner('FINAL APPROACH', 'Harbour Town · gear down, lanterns lit', 99);
    },
  };
  (poses[shot] || poses.start)();
  if (st.banner) st.banner.until = st.time + 99;
}

// ---- main loop --------------------------------------------------------------
let view = { scale: 1, ox: 0, oy: 0 };
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
}
window.addEventListener('resize', resize);
resize();
initInput(canvas, (clientX, clientY) => {
  const rect = canvas.getBoundingClientRect();
  const px = (clientX - rect.left) * (canvas.width / rect.width);
  const py = (clientY - rect.top) * (canvas.height / rect.height);
  return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
});
window.addEventListener('pointerdown', initAudio, { once: false });
window.addEventListener('keydown', initAudio);

if (shot) applyShot();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shot) dt = 0; // frozen pose for screenshots

  for (const key of takePresses()) {
    if (key === 'm') { st.muted = setMuted(!isMuted()); }
    if (st.mode === 'title') {
      if (key === '1' || key === '2' || key === '3') { st.courseIndex = Number(key) - 1; sfx.click(); }
      if (key === 'enter' || key === ' ') startCourse(st.courseIndex);
    } else if (st.mode === 'play') {
      if (key === 'p' || key === 'escape') st.mode = 'pause';
      if (key === 'r') startCourse(st.courseIndex);
      if (key === 'wheelup') st.plane.throttle = clamp(st.plane.throttle + 0.08, 0, 1);
      if (key === 'wheeldown') st.plane.throttle = clamp(st.plane.throttle - 0.08, 0, 1);
    } else if (st.mode === 'pause') {
      if (key === 'p' || key === 'escape' || key === 'enter') st.mode = 'play';
      if (key === 'r') startCourse(st.courseIndex);
    } else if (st.mode === 'complete' || st.mode === 'over') {
      if (key === 'r') startCourse(st.courseIndex);
      if (key === 'enter') {
        if (st.mode === 'complete' && st.courseIndex < COURSES.length - 1) startCourse(st.courseIndex + 1);
        else startCourse(st.courseIndex);
      }
      if (key === 'escape') { st.mode = 'title'; st.course = COURSES[st.courseIndex]; }
    }
  }

  if (dt > 0) {
    st.time += dt;
    if (st.mode === 'title') {
      // Scenic autopilot circle around Lantern Isle behind the menu.
      const p = st.plane;
      p.heading += dt * 0.055;
      p.roll += (0.24 - p.roll) * dt;
      p.x += Math.sin(p.heading) * p.speed * dt;
      p.z += Math.cos(p.heading) * p.speed * dt;
      p.y += Math.sin(st.time * 0.4) * dt * 6;
      st.day = 0.30 + Math.sin(st.time * 0.01) * 0.03;
    } else if (st.mode === 'play') {
      st.elapsed += dt;
      st.timeLeft -= dt;
      st.day = clamp(st.day + dt / 1400, 0.05, 0.98); // slow day cycle
      if (st.timeLeft <= 0) {
        st.timeLeft = 0;
        endRun('over', 'Out of time — the festival started without your lanterns.');
      } else {
        updateFlight(dt);
      }
    }
    st._shake = Math.max(0, st._shake - dt * 1.6);
    updateAudio(st.plane.throttle, st.plane.speed, st.mode === 'play' || st.mode === 'title');
  }

  // ---- draw ----
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b1626';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  if (st._shake > 0) {
    ctx.translate((Math.random() - 0.5) * st._shake * 22, (Math.random() - 0.5) * st._shake * 16);
  }
  const target = drawScene(ctx, st);
  drawPlane(ctx, st, W / 2, st.mode === 'title' ? H * 0.76 : H * 0.66);
  if (st.mode === 'title') drawTitle();
  else {
    drawHUD(ctx, st, target);
    if (st.mode === 'pause') drawPause();
    if (st.mode === 'complete' || st.mode === 'over') drawEndScreen();
  }
  ctx.restore();
}
requestAnimationFrame(frame);
