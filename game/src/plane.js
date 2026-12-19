// plane.js — the aircraft sprite (drawn entirely in code, chase view from
// behind-above) and the lit instrument HUD: compass tape, altimeter, airspeed,
// artificial horizon, throttle, minimap, target arrow and warnings.

import { W, H } from './render.js';
import { ISLANDS, RUNWAYS } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

/** Draw the lantern-laden prop plane centred at (cx, cy), banked by roll. */
export function drawPlane(ctx, st, cx = W / 2, cy = H * 0.66) {
  const p = st.plane;
  const scale = 1.0;
  ctx.save();
  ctx.translate(cx, cy + Math.sin(st.time * 2.1) * 2.5);
  ctx.rotate(p.roll * 0.92);
  ctx.scale(scale, scale);

  // Soft shadow glow of lantern light under the wings.
  const glow = ctx.createRadialGradient(0, 26, 8, 0, 26, 230);
  glow.addColorStop(0, 'rgba(255,190,90,0.20)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.ellipse(0, 26, 235, 74, 0, 0, TAU); ctx.fill();

  // Propeller blur disc at the nose (top of frame = forward).
  const propA = 0.10 + p.throttle * 0.10;
  ctx.beginPath(); ctx.ellipse(0, -118, 86, 15, 0, 0, TAU);
  ctx.fillStyle = `rgba(230,238,248,${propA})`; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -118, 86, 15, 0, 0, TAU);
  ctx.strokeStyle = `rgba(255,255,255,${propA + 0.14})`; ctx.lineWidth = 2; ctx.stroke();
  // Spinning blade hints.
  const ba = st.time * (14 + p.throttle * 30);
  ctx.strokeStyle = 'rgba(40,36,34,0.55)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(Math.cos(ba) * -80, -118 + Math.sin(ba) * -13);
  ctx.lineTo(Math.cos(ba) * 80, -118 + Math.sin(ba) * 13);
  ctx.stroke();

  // Main wings (swept, cream with crimson tips and roundels).
  for (const side of [-1, 1]) {
    const wing = ctx.createLinearGradient(0, 0, side * 215, 0);
    wing.addColorStop(0, '#f3e3c2'); wing.addColorStop(0.72, '#e8cf9e'); wing.addColorStop(1, '#c8452f');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(side * 14, -52);
    ctx.lineTo(side * 212, -6);
    ctx.quadraticCurveTo(side * 224, 2, side * 214, 14);
    ctx.lineTo(side * 20, 26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,40,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Aileron line + roundel.
    ctx.strokeStyle = 'rgba(120,70,40,0.4)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(side * 120, 2); ctx.lineTo(side * 208, 11); ctx.stroke();
    ctx.beginPath(); ctx.arc(side * 158, 2, 15, 0, TAU); ctx.fillStyle = '#c8452f'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 158, 2, 9.5, 0, TAU); ctx.fillStyle = '#f7ecd2'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 158, 2, 4.6, 0, TAU); ctx.fillStyle = '#274b73'; ctx.fill();
    // Navigation light: red port, green starboard, blinking strobe.
    const nav = side < 0 ? '255,70,60' : '70,255,140';
    const blink = (st.time % 1.2) < 0.12 ? 1 : 0.55;
    const ng = ctx.createRadialGradient(side * 216, 4, 0, side * 216, 4, 22);
    ng.addColorStop(0, `rgba(${nav},${blink})`); ng.addColorStop(1, `rgba(${nav},0)`);
    ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(side * 216, 4, 22, 0, TAU); ctx.fill();
  }

  // Fuselage: tapered body, nose cowling to tail.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#b98a58'); body.addColorStop(0.32, '#f6e7c6');
  body.addColorStop(0.55, '#fff6de'); body.addColorStop(1, '#c79a63');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -126);
  ctx.quadraticCurveTo(27, -112, 28, -64);
  ctx.quadraticCurveTo(27, 6, 17, 78);
  ctx.quadraticCurveTo(12, 116, 0, 124);
  ctx.quadraticCurveTo(-12, 116, -17, 78);
  ctx.quadraticCurveTo(-27, 6, -28, -64);
  ctx.quadraticCurveTo(-27, -112, 0, -126);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,40,0.6)'; ctx.lineWidth = 2; ctx.stroke();
  // Crimson cheatline.
  ctx.fillStyle = '#c8452f';
  ctx.beginPath();
  ctx.moveTo(-26, -38); ctx.quadraticCurveTo(0, -28, 26, -38);
  ctx.lineTo(24, -18); ctx.quadraticCurveTo(0, -9, -24, -18);
  ctx.closePath(); ctx.fill();

  // Engine cowling + exhausts.
  ctx.fillStyle = '#8c3a2a';
  ctx.beginPath(); ctx.ellipse(0, -108, 24, 20, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5d2a1e';
  ctx.beginPath(); ctx.ellipse(0, -116, 11, 8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(0, -118, 5, 0, TAU); ctx.fill();

  // Glass canopy with pilot silhouette and sky reflection.
  const canopy = ctx.createLinearGradient(-18, -78, 18, -18);
  canopy.addColorStop(0, '#bfe6f7'); canopy.addColorStop(0.5, '#5d93b8'); canopy.addColorStop(1, '#2c5878');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(0, -84);
  ctx.quadraticCurveTo(19, -76, 18, -44);
  ctx.quadraticCurveTo(17, -16, 0, -10);
  ctx.quadraticCurveTo(-17, -16, -18, -44);
  ctx.quadraticCurveTo(-19, -76, 0, -84);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(30,36,48,0.85)'; // pilot helmet
  ctx.beginPath(); ctx.arc(0, -40, 9, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e8b13c';
  ctx.beginPath(); ctx.arc(0, -44, 9, Math.PI, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-11, -74); ctx.quadraticCurveTo(-14, -48, -9, -26); ctx.stroke();
  // Canopy frame bars.
  ctx.strokeStyle = 'rgba(52,44,38,0.85)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-18, -52); ctx.quadraticCurveTo(0, -46, 18, -52); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -84); ctx.lineTo(0, -12); ctx.stroke();

  // Tailplane + vertical fin with lantern emblem.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#ecd3a2';
    ctx.beginPath();
    ctx.moveTo(side * 8, 84);
    ctx.lineTo(side * 84, 104);
    ctx.quadraticCurveTo(side * 90, 110, side * 82, 116);
    ctx.lineTo(side * 10, 112);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,40,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#c8452f';
    ctx.beginPath();
    ctx.moveTo(side * 62, 99); ctx.lineTo(side * 84, 104); ctx.lineTo(side * 82, 116); ctx.lineTo(side * 60, 112);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#c8452f';
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.quadraticCurveTo(7, 92, 5, 122);
  ctx.lineTo(-5, 122);
  ctx.quadraticCurveTo(-7, 92, 0, 62);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd98a'; // lantern emblem on the fin
  ctx.beginPath(); ctx.ellipse(0, 96, 4.6, 7, 0, 0, TAU); ctx.fill();

  // Glowing paper lanterns slung under each wing — the cargo.
  for (const side of [-1, 1]) {
    for (const off of [72, 122, 172]) {
      const lx = side * off, ly = 30 + Math.sin(st.time * 2.4 + off) * 2.4;
      ctx.strokeStyle = 'rgba(80,55,35,0.8)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(lx, 12); ctx.lineTo(lx, ly - 12); ctx.stroke();
      const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 30);
      lg.addColorStop(0, 'rgba(255,226,150,0.95)');
      lg.addColorStop(0.45, 'rgba(255,176,72,0.55)');
      lg.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(lx, ly, 30, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb84d';
      ctx.beginPath(); ctx.ellipse(lx, ly, 10.5, 12.5, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(160,80,30,0.65)'; ctx.lineWidth = 1.2;
      for (const k of [-0.55, 0, 0.55]) {
        ctx.beginPath(); ctx.ellipse(lx, ly, Math.abs(k) * 10.5 + 1.5, 12.5, 0, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = '#7a3b22';
      ctx.fillRect(lx - 5, ly - 15, 10, 3.4); ctx.fillRect(lx - 5, ly + 11.6, 10, 3.4);
    }
  }
  ctx.restore();

  // Exhaust puffs trailing behind (screen-space, unrotated).
  if (st.mode === 'play' || st.shot) {
    for (let i = 0; i < 7; i++) {
      const t = ((st.time * 1.7 + i / 7) % 1);
      const x = cx + Math.sin(p.roll) * 0 + (i % 2 ? 16 : -16) + Math.sin(st.time * 3 + i * 2) * 5 * t;
      const y = cy + 92 + t * 120;
      ctx.beginPath(); ctx.arc(x, y, 4 + t * 15, 0, TAU);
      ctx.fillStyle = `rgba(240,244,248,${0.20 * (1 - t) * (0.4 + p.throttle)})`;
      ctx.fill();
    }
  }
}

// ---- HUD --------------------------------------------------------------------
function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,20,38,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.35)';
  ctx.lineWidth = 1.4; ctx.stroke();
}

function gauge(ctx, cx, cy, r, label, valueText, frac, ticks, dangerFrom = 2) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = 'rgba(12,22,40,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (a1 - a0) * (i / ticks);
    const danger = i / ticks >= dangerFrom;
    ctx.strokeStyle = danger ? '#ff6a55' : 'rgba(240,230,200,0.85)';
    ctx.lineWidth = i % 2 ? 1.4 : 2.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - (i % 2 ? 12 : 16)), cy + Math.sin(a) * (r - (i % 2 ? 12 : 16)));
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
  ctx.strokeStyle = '#ffc44d'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13)); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4.6, 0, TAU); ctx.fillStyle = '#ffe2a0'; ctx.fill();
  ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(valueText, cx, cy + r * 0.52);
  ctx.font = '600 10px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,225,170,0.8)';
  ctx.fillText(label, cx, cy + r * 0.52 + 14);
}

function compassTape(ctx, st) {
  const w = 430, x = W / 2 - w / 2, y = 16, h = 40;
  panel(ctx, x, y, w, h, 10);
  const headingDeg = ((st.plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -70; d <= 70; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const off = deg - headingDeg;
    if (Math.abs(off) > 68) continue;
    const tx = W / 2 + off * 3.05;
    const norm = ((deg % 360) + 360) % 360;
    if (names[norm] !== undefined) {
      ctx.fillStyle = norm === 0 ? '#ff8a70' : '#ffe9bd';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillText(names[norm], tx, y + 27);
    } else if (norm % 30 === 0) {
      ctx.fillStyle = 'rgba(255,233,189,0.9)';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(String(norm / 10).padStart(2, '0'), tx, y + 26);
    } else {
      ctx.fillStyle = 'rgba(255,233,189,0.55)';
      ctx.fillRect(tx - 0.8, y + 24, 1.6, 8);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h - 2); ctx.lineTo(W / 2 - 8, y + h - 13); ctx.lineTo(W / 2 + 8, y + h - 13);
  ctx.closePath(); ctx.fill();
}

function horizon(ctx, st, cx, cy, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-st.plane.roll);
  const pitchPx = clamp(st.plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#6db3e8'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.4;
  for (const k of [-2, -1, 1, 2]) {
    const yy = pitchPx - k * r * 0.28, ww = r * (Math.abs(k) === 1 ? 0.42 : 0.26);
    ctx.beginPath(); ctx.moveTo(-ww, yy); ctx.lineTo(ww, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = 'rgba(255,205,120,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffc44d'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx, cy + r * 0.14);
  ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,225,170,0.85)'; ctx.textAlign = 'center';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('ATTITUDE', cx, cy + r + 14);
}

function minimap(ctx, st) {
  const cx = W - 104, cy = 116, r = 82;
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, TAU);
  ctx.fillStyle = 'rgba(10,24,44,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  const sea = ctx.createRadialGradient(cx, cy, 6, cx, cy, r);
  sea.addColorStop(0, '#1d5f8e'); sea.addColorStop(1, '#123f63');
  ctx.fillStyle = sea; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 9500;
  const mx = (x) => cx + (x - st.plane.x) * scale;
  const mz = (z) => cy - (z - st.plane.z) * scale;
  for (const isl of ISLANDS) {
    ctx.beginPath();
    ctx.ellipse(mx(isl.x), mz(isl.z), isl.r * scale, isl.r * scale, 0, 0, TAU);
    ctx.fillStyle = isl.biome === 'snow' ? '#dfeaf4' : isl.biome === 'desert' ? '#e3b878' : '#5da862';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,220,170,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  for (const rw of RUNWAYS) {
    ctx.fillStyle = '#f2f2ea';
    ctx.fillRect(mx(rw.x) - 4, mz(rw.z) - 1.6, 8, 3.2);
  }
  if (st.course) {
    st.course.rings.forEach((ring, i) => {
      ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === st.ringIndex ? 6 : 4, 0, TAU);
      ctx.strokeStyle = i < st.ringIndex ? '#6ee6a0' : i === st.ringIndex ? '#ffc44d' : 'rgba(150,215,255,0.9)';
      ctx.lineWidth = 2.4; ctx.stroke();
    });
  }
  // Plane wedge.
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(st.plane.heading);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(6, 8); ctx.lineTo(0, 4); ctx.lineTo(-6, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('N', cx, cy - r + 15);
  // Wind arrow + label under the map.
  const wa = st.windDir;
  ctx.save(); ctx.translate(cx - 34, cy + r + 24); ctx.rotate(wa);
  ctx.strokeStyle = '#9fd8ff'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -10);
  ctx.moveTo(-5, -4); ctx.lineTo(0, -11); ctx.lineTo(5, -4); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(210,235,255,0.95)'; ctx.textAlign = 'left';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`WIND ${Math.round(st.windSpeed * 1.94)} kt`, cx - 18, cy + r + 29);
}

/** Full HUD for play / screenshot poses. `target` comes from drawScene. */
export function drawHUD(ctx, st, target) {
  const p = st.plane;
  compassTape(ctx, st);
  minimap(ctx, st);

  // Score / timer / course panel, top-left.
  panel(ctx, 18, 16, 252, 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffc44d'; ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText(st.course ? st.course.name.toUpperCase() : 'FREE FLIGHT', 34, 42);
  ctx.fillStyle = '#fff3da'; ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`★ ${st.score}`, 34, 76);
  const t = Math.max(0, st.timeLeft);
  const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
  ctx.fillStyle = t < 25 ? '#ff8a70' : '#cfe8ff';
  ctx.font = '800 24px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, 254, 76);
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,233,189,0.85)';
  ctx.font = '600 13px system-ui, sans-serif';
  const ringText = st.course
    ? (st.ringIndex < st.course.rings.length
      ? `Ring ${st.ringIndex + 1} of ${st.course.rings.length}`
      : `Land at ${RUNWAYS[st.course.runway].name}`)
    : '';
  ctx.fillText(ringText, 34, 100);
  if (st.course) { // ring pips
    st.course.rings.forEach((_, i) => {
      ctx.beginPath(); ctx.arc(196 + i * 17, 96, 5.5, 0, TAU);
      ctx.fillStyle = i < st.ringIndex ? '#6ee6a0' : i === st.ringIndex ? '#ffc44d' : 'rgba(255,255,255,0.28)';
      ctx.fill();
    });
  }

  // Bottom instrument cluster: speed | horizon | altitude, throttle bar.
  const baseY = H - 98;
  panel(ctx, W / 2 - 330, H - 178, 660, 166, 18);
  const knots = p.speed * 1.94;
  gauge(ctx, W / 2 - 218, baseY, 58, 'KNOTS', String(Math.round(knots)), knots / 220, 11, 0.86);
  horizon(ctx, st, W / 2, baseY, 58);
  const altFt = Math.max(0, p.y * 3.281);
  gauge(ctx, W / 2 + 218, baseY, 58, 'ALT FT', String(Math.round(altFt)), altFt / 4000, 10);
  // Throttle + vertical speed readouts flanking the cluster.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,225,170,0.9)'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('THROTTLE', W / 2 - 218, H - 160);
  const tx = W / 2 - 268, ty = H - 32;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(tx, ty, 100, 10, 5); ctx.fill();
  ctx.fillStyle = '#ffc44d';
  ctx.beginPath(); ctx.roundRect(tx, ty, 100 * clamp(p.throttle, 0, 1), 10, 5); ctx.fill();
  const vs = Math.round(p.vy * 196.85);
  ctx.fillStyle = vs < -700 ? '#ff8a70' : '#cfe8ff';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(`${vs > 0 ? '▲' : vs < 0 ? '▼' : '■'} ${Math.abs(vs)} fpm`, W / 2 + 218, H - 24);
  ctx.fillStyle = 'rgba(255,225,170,0.9)'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('VERT SPEED', W / 2 + 218, H - 160);

  // Target arrow: edge-clamped pointer with distance when off-centre.
  if (target) {
    const dx = target.x - W / 2, dy = target.y - H * 0.44;
    const off = Math.abs(dx) > 300 || Math.abs(dy) > 210 || target.x < 0 || target.x > W;
    if (off) {
      const ang = Math.atan2(dy, dx);
      const ax = W / 2 + Math.cos(ang) * 300, ay = H * 0.44 + Math.sin(ang) * 205;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
      ctx.fillStyle = '#ffc44d';
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-5, 0); ctx.lineTo(-12, 13);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffe9bd'; ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(target.dist)} m`, ax, ay + 34);
    } else {
      ctx.fillStyle = 'rgba(255,233,189,0.95)'; ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${target.kind === 'runway' ? '🛬' : '◎'} ${Math.round(target.dist)} m`, target.x, target.y - 58);
    }
  }

  // Stall warning.
  if (st.stalling) {
    const blink = (st.time % 0.7) < 0.45;
    if (blink) {
      ctx.fillStyle = 'rgba(190,40,28,0.88)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 118, 128, 236, 44, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 26px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚠ STALL', W / 2, 159);
    }
  }
  // Centre message banner (ring cleared, course events).
  if (st.banner && st.time < st.banner.until) {
    const a = clamp((st.banner.until - st.time) / 0.5, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.font = '900 40px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(20,30,55,0.75)';
    ctx.strokeText(st.banner.text, W / 2, 216);
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(st.banner.text, W / 2, 216);
    if (st.banner.sub) {
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeText(st.banner.sub, W / 2, 246);
      ctx.fillStyle = '#fff3da'; ctx.fillText(st.banner.sub, W / 2, 246);
    }
    ctx.restore();
  }
  // Controls hint, bottom-left (fades after the opening seconds of a course).
  if (st.mode === 'play' && st.elapsed < 14 && !st.shot) {
    ctx.fillStyle = 'rgba(8,18,34,0.55)';
    ctx.beginPath(); ctx.roundRect(18, H - 96, 330, 78, 12); ctx.fill();
    ctx.fillStyle = 'rgba(255,243,218,0.95)'; ctx.font = '600 14.5px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('↑↓ / W S pitch · ←→ / A D roll', 34, H - 68);
    ctx.fillText('Shift / Ctrl throttle · Q E rudder', 34, H - 45);
    ctx.fillText('Hold mouse to steer · P pause · M mute', 34, H - 22);
  }
  if (st.muted) {
    ctx.fillStyle = 'rgba(255,233,189,0.9)'; ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('🔇 MUTED (M)', W - 20, H - 20);
  }
}
