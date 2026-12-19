// render.js — Canvas 2D pseudo-3D renderer. A real perspective projection of
// a terrain heightfield mesh, scenery objects, rings and runways, painter-
// sorted far-to-near, under a gradient sky with sun, clouds and birds.
// Logical stage is 1280x800; main.js scales it to the window.

import { ISLANDS, RUNWAYS, TREES, HOUSES, LIGHTHOUSES, BOATS, CLOUDS, BIRDS, heightAt, biomeAt, noise } from './world.js';

export const W = 1280, H = 800;
const FOCAL = 780;

// ---- tiny colour helpers ----------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// Palettes keyed by time of day (day: 0 dawn … 0.5 noon … 1 dusk).
function palette(day) {
  const dusk = clamp((day - 0.62) / 0.38, 0, 1);          // 0 day → 1 sunset
  const dawn = clamp((0.34 - day) / 0.34, 0, 1);
  const warm = Math.max(dusk, dawn * 0.8);
  return {
    warm,
    skyTop: mix([58, 132, 205], [43, 52, 110], warm),
    skyMid: mix([126, 190, 232], [232, 122, 84], warm),
    skyLow: mix([205, 236, 248], [255, 190, 110], warm),
    fog: mix([186, 220, 240], [248, 176, 118], warm),
    sea: mix([24, 104, 158], [38, 74, 128], warm),
    seaDeep: mix([13, 70, 122], [24, 48, 96], warm),
    sun: mix([255, 246, 200], [255, 166, 66], warm),
    ambient: 1 - warm * 0.22,
  };
}

// Terrain colour by biome, height and slope, shaded by a fixed sun direction.
function groundColor(biome, h, slope, shade, pal) {
  let c;
  if (h < 2.5) c = [238, 220, 168];                                   // wet sand
  else if (biome === 'desert') c = mix([236, 196, 128], [196, 128, 74], clamp(h / 170, 0, 1));
  else if (biome === 'snow') c = h > 120 ? mix([226, 236, 248], [255, 255, 255], clamp((h - 120) / 200, 0, 1))
                                         : mix([96, 138, 96], [168, 196, 190], clamp(h / 120, 0, 1));
  else c = mix([88, 168, 84], [38, 112, 62], clamp(h / 170, 0, 1));  // green hills
  if (slope > 0.85 && h > 30) c = mix(c, biome === 'desert' ? [160, 96, 62] : [112, 104, 98], clamp((slope - 0.85) * 1.4, 0, 0.75));
  const k = (0.62 + shade * 0.55) * pal.ambient;
  return [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
}

/**
 * Draw the whole 3D scene for `state` (plane pose, course, time, day...).
 * Returns screen info about the active target for the HUD arrow.
 */
export function drawScene(ctx, st) {
  const pal = palette(st.day);
  const p = st.plane;
  // Camera: chase view behind and above the aircraft, looking past it.
  const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
  const fwd = [Math.sin(p.heading) * cp, sp, Math.cos(p.heading) * cp];
  const cam = [
    p.x - fwd[0] * 46, p.y - fwd[1] * 46 + 15, p.z - fwd[2] * 46,
  ];
  // Look slightly down the flight path so terrain and target fill the frame.
  const lookPitch = p.pitch * 0.55 - 0.055;
  const lc = Math.cos(lookPitch);
  const F = [Math.sin(p.heading) * lc, Math.sin(lookPitch), Math.cos(p.heading) * lc];
  // Roll the camera a little with the plane for feel (not the full bank).
  const roll = p.roll * 0.38;
  let R = [F[2], 0, -F[0]];
  const rl = Math.hypot(R[0], R[2]) || 1; R = [R[0] / rl, 0, R[2] / rl];
  let U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]]; // F x R = up
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const Rr = [R[0] * cr + U[0] * sr, R[1] * cr + U[1] * sr, R[2] * cr + U[2] * sr];
  const Ur = [-R[0] * sr + U[0] * cr, -R[1] * sr + U[1] * cr, -R[2] * sr + U[2] * cr];

  const horizonY = H * 0.5 + Math.tan(-lookPitch) * FOCAL * 0.0; // projection handles it
  void horizonY;

  /** Project a world point; null when behind the camera. */
  function proj(x, y, z) {
    const dx = x - cam[0], dy = y - cam[1], dz = z - cam[2];
    const cz = dx * F[0] + dy * F[1] + dz * F[2];
    if (cz < 4) return null;
    const cx = dx * Rr[0] + dy * Rr[1] + dz * Rr[2];
    const cy = dx * Ur[0] + dy * Ur[1] + dz * Ur[2];
    return { x: W / 2 + (FOCAL * cx) / cz, y: H / 2 - (FOCAL * cy) / cz, z: cz, s: FOCAL / cz };
  }
  st._proj = proj;

  drawSky(ctx, st, pal, F, proj);
  drawDistantIslands(ctx, st, pal, proj);
  drawTerrain(ctx, st, pal, cam, proj);
  drawRunways(ctx, st, pal, proj);
  drawObjects(ctx, st, pal, proj);
  drawClouds(ctx, st, pal, proj);
  const target = drawRings(ctx, st, pal, proj);
  drawBirds(ctx, st, proj);
  // Warm vignette / atmosphere wash.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, `rgba(10,18,40,${0.16 + pal.warm * 0.1})`);
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return target;
}

function drawSky(ctx, st, pal, F, proj) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, css(pal.skyTop));
  g.addColorStop(0.55, css(pal.skyMid));
  g.addColorStop(1, css(pal.skyLow));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Sea base under everything (terrain mesh covers the near field).
  ctx.fillStyle = css(pal.fog); ctx.fillRect(0, H * 0.5, W, H * 0.5);

  // Sun: fixed azimuth in the west, elevation from time of day.
  const sunAz = -1.85, sunEl = 0.16 + Math.sin(st.day * Math.PI) * 0.75;
  const sd = [Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), Math.cos(sunAz) * Math.cos(sunEl)];
  const cam = st.plane;
  const sp = proj(cam.x + sd[0] * 9000, cam.y + sd[1] * 9000, cam.z + sd[2] * 9000);
  if (sp) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 340);
    glow.addColorStop(0, css(pal.sun, 0.95));
    glow.addColorStop(0.12, css(pal.sun, 0.55));
    glow.addColorStop(1, css(pal.sun, 0));
    ctx.fillStyle = glow; ctx.fillRect(sp.x - 340, sp.y - 340, 680, 680);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2);
    ctx.fillStyle = css(mix(pal.sun, [255, 255, 255], 0.5)); ctx.fill();
  }
  // Faint stars as dusk deepens.
  if (pal.warm > 0.55) {
    ctx.fillStyle = `rgba(255,255,255,${(pal.warm - 0.55) * 1.1})`;
    for (let i = 0; i < 90; i++) {
      const x = noise(i * 3.1, 7) * W, y = noise(i * 1.7, 13) * H * 0.34;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  void F;
}

// Far islands beyond the terrain mesh, as hazy layered silhouettes.
function drawDistantIslands(ctx, st, pal, proj) {
  const items = [];
  for (const isl of ISLANDS) {
    const d = Math.hypot(isl.x - st.plane.x, isl.z - st.plane.z);
    if (d < 3400) continue;
    items.push({ isl, d });
  }
  items.sort((a, b) => b.d - a.d);
  for (const { isl, d } of items) {
    const pts = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = t * Math.PI; // arc across the dome
      // Sample the dome silhouette perpendicular-ish to the view: use world
      // points along a line through the island centre facing the camera.
      const vx = st.plane.x - isl.x, vz = st.plane.z - isl.z;
      const vl = Math.hypot(vx, vz) || 1;
      const px = -vz / vl, pz = vx / vl;
      const off = Math.cos(a) * isl.r * 1.05;
      const x = isl.x + px * off, z = isl.z + pz * off;
      const dome = Math.sqrt(Math.max(0, 1 - (off / (isl.r * 1.05)) ** 2));
      const y = isl.h * 0.9 * Math.pow(dome, 1.7) * (0.8 + noise(isl.x * 0.01 + t * 5, isl.z * 0.01) * 0.4);
      const q = proj(x, y, z);
      if (!q) { pts.length = 0; break; }
      pts.push(q);
    }
    if (pts.length < 3) continue;
    const fogK = clamp((d - 3400) / 7000, 0, 0.88);
    const base = isl.biome === 'snow' ? [150, 175, 205] : isl.biome === 'desert' ? [205, 160, 110] : [74, 128, 96];
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 30);
    for (const q of pts) ctx.lineTo(q.x, q.y);
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y + 30);
    ctx.closePath();
    ctx.fillStyle = css(mix(base, pal.fog, fogK), 0.92);
    ctx.fill();
  }
}

// The heightfield mesh: rings of quads around the plane, coarser with range.
function drawTerrain(ctx, st, pal, cam, proj) {
  const p = st.plane;
  const STEP = 55, RAD = 3000;
  const gx0 = Math.round((p.x - RAD) / STEP), gx1 = Math.round((p.x + RAD) / STEP);
  const gz0 = Math.round((p.z - RAD) / STEP), gz1 = Math.round((p.z + RAD) / STEP);
  // Cache heights for this frame's grid.
  const nx = gx1 - gx0 + 1, nz = gz1 - gz0 + 1;
  const hs = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    hs[j * nx + i] = heightAt((gx0 + i) * STEP, (gz0 + j) * STEP);
  }
  const quads = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const x = (gx0 + i) * STEP, z = (gz0 + j) * STEP;
    const cxm = x + STEP / 2, czm = z + STEP / 2;
    const dist = Math.hypot(cxm - cam[0], czm - cam[2]);
    if (dist > RAD) continue;
    // Skip cells entirely behind the camera (cheap dot with heading).
    const dx = cxm - p.x, dz = czm - p.z;
    if (dx * Math.sin(p.heading) + dz * Math.cos(p.heading) < -420) continue;
    quads.push({ i, j, x, z, dist });
  }
  quads.sort((a, b) => b.dist - a.dist);
  const sunDir = [-0.55, 0.8, -0.35];
  for (const q of quads) {
    const { i, j, x, z } = q;
    const h00 = hs[j * nx + i], h10 = hs[j * nx + i + 1];
    const h01 = hs[(j + 1) * nx + i], h11 = hs[(j + 1) * nx + i + 1];
    const hc = (h00 + h10 + h01 + h11) / 4;
    const a = proj(x, Math.max(h00, -2), z), b = proj(x + STEP, Math.max(h10, -2), z);
    const c = proj(x + STEP, Math.max(h11, -2), z + STEP), d = proj(x, Math.max(h01, -2), z + STEP);
    if (!a || !b || !c || !d) continue;
    // Off-screen cull.
    const minX = Math.min(a.x, b.x, c.x, d.x), maxX = Math.max(a.x, b.x, c.x, d.x);
    if (maxX < -80 || minX > W + 80) continue;
    let col;
    if (hc < 0.6) {
      // Sea: checker sparkle + depth tint + a sun-glint lane.
      const sparkle = noise(x * 0.02 + st.time * 0.35, z * 0.02);
      col = mix(pal.seaDeep, pal.sea, clamp(0.35 + sparkle * 0.65, 0, 1));
      if (sparkle > 0.86) col = mix(col, [255, 240, 200], 0.35);
      if (hc > -3) col = mix(col, [86, 196, 196], 0.45); // shallows
    } else {
      const dhx = (h10 + h11 - h00 - h01) / (2 * STEP);
      const dhz = (h01 + h11 - h00 - h10) / (2 * STEP);
      const slope = Math.hypot(dhx, dhz);
      const nl = Math.hypot(dhx, 1, dhz);
      const shade = clamp((-dhx * sunDir[0] + sunDir[1] - dhz * sunDir[2]) / nl, 0, 1.25);
      col = groundColor(biomeAt(x + STEP / 2, z + STEP / 2), hc, slope, shade, pal);
      // Field / terrace patchwork on gentle green lowland.
      if (hc > 4 && hc < 70 && slope < 0.35) {
        const patch = noise(Math.floor(x / 220) * 1.3, Math.floor(z / 220) * 1.3);
        if (patch > 0.62) col = mix(col, [196, 184, 96], 0.4);
        else if (patch < 0.3) col = mix(col, [52, 128, 70], 0.35);
      }
    }
    const fogK = clamp((q.dist - 1500) / 2100, 0, 0.86);
    if (fogK > 0) col = mix(col, pal.fog, fogK);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = css(col);
    ctx.fill();
    ctx.strokeStyle = css(col); ctx.lineWidth = 1.1; ctx.stroke();
  }
}

function quad(ctx, proj, pts, fill) {
  const qs = pts.map(([x, y, z]) => proj(x, y, z));
  if (qs.some((q) => !q)) return null;
  ctx.beginPath();
  ctx.moveTo(qs[0].x, qs[0].y);
  for (let i = 1; i < qs.length; i++) ctx.lineTo(qs[i].x, qs[i].y);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  return qs;
}

function drawRunways(ctx, st, pal, proj) {
  RUNWAYS.forEach((rw, idx) => {
    const d = Math.hypot(rw.x - st.plane.x, rw.z - st.plane.z);
    if (d > 4200) return;
    const s = Math.sin(rw.heading), c = Math.cos(rw.heading);
    const along = [s, c], across = [c, -s];
    const P = (a, b, lift = 0.6) => [rw.x + along[0] * a + across[0] * b, rw.alt + lift, rw.z + along[1] * a + across[1] * b];
    const hl = rw.len / 2, hw = rw.wid / 2;
    const active = st.course && st.course.runway === idx;
    // Apron + strip.
    quad(ctx, proj, [P(-hl - 26, -hw - 20, 0.3), P(hl + 26, -hw - 20, 0.3), P(hl + 26, hw + 20, 0.3), P(-hl - 26, hw + 20, 0.3)], css(mix([120, 118, 110], pal.fog, clamp(d / 6000, 0, 0.6))));
    quad(ctx, proj, [P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)], css(mix([52, 56, 64], pal.fog, clamp(d / 6000, 0, 0.6))));
    // Threshold piano keys + centreline dashes.
    for (let i = -2; i <= 2; i++) {
      quad(ctx, proj, [P(-hl + 4, i * hw * 0.36 - 2.4, 0.9), P(-hl + 34, i * hw * 0.36 - 2.4, 0.9), P(-hl + 34, i * hw * 0.36 + 2.4, 0.9), P(-hl + 4, i * hw * 0.36 + 2.4, 0.9)], 'rgba(245,245,240,0.92)');
    }
    for (let a = -hl + 70; a < hl - 40; a += 64) {
      quad(ctx, proj, [P(a, -1.8, 0.9), P(a + 34, -1.8, 0.9), P(a + 34, 1.8, 0.9), P(a, 1.8, 0.9)], 'rgba(245,245,240,0.85)');
    }
    // Edge lights (amber, brighter at dusk) + PAPI-style approach lights.
    const lit = 0.45 + pal.warm * 0.55;
    for (let a = -hl; a <= hl; a += 62) {
      for (const b of [-hw - 4, hw + 4]) {
        const q = proj(...P(a, b, 2));
        if (!q) continue;
        const r = clamp(2.6 * q.s * 12, 1.2, 5);
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2);
        g.addColorStop(0, `rgba(255,196,80,${lit})`); g.addColorStop(1, 'rgba(255,196,80,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (active) {
      // Pulsing beacon column over the destination so it reads from afar.
      const q = proj(rw.x, rw.alt + 6, rw.z);
      if (q) {
        const pulse = 0.5 + 0.5 * Math.sin(st.time * 2.6);
        const g = ctx.createLinearGradient(0, q.y - 260, 0, q.y);
        g.addColorStop(0, 'rgba(255,210,90,0)');
        g.addColorStop(1, `rgba(255,210,90,${0.10 + pulse * 0.08})`);
        ctx.fillStyle = g;
        ctx.fillRect(q.x - 7, q.y - 230, 14, 230);
      }
    }
  });
}

// Trees, houses, lighthouses, boats — billboards/boxes sorted by depth.
function drawObjects(ctx, st, pal, proj) {
  const p = st.plane;
  const items = [];
  const add = (kind, o, range) => {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < range) items.push({ kind, o, d });
  };
  for (const t of TREES) add('tree', t, 2100);
  for (const h of HOUSES) add('house', h, 2600);
  for (const l of LIGHTHOUSES) add('light', l, 5200);
  for (const b of BOATS) add('boat', b, 3200);
  items.sort((a, b) => b.d - a.d);

  for (const { kind, o, d } of items) {
    const fogK = clamp((d - 1300) / 2600, 0, 0.8);
    if (kind === 'tree') {
      const base = proj(o.x, o.y, o.z), top = proj(o.x, o.y + o.s * 1.35, o.z);
      if (!base || !top) continue;
      const wdt = clamp(o.s * 0.5 * base.s, 0.6, 46);
      const green = o.pine ? mix([34, 104, 58], [66, 150, 74], o.hue) : mix([70, 140, 60], [130, 180, 70], o.hue);
      ctx.fillStyle = css(mix(green, pal.fog, fogK));
      ctx.beginPath();
      ctx.moveTo(base.x - wdt, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + wdt, base.y);
      ctx.closePath(); ctx.fill();
      if (d < 700) { // lit side
        ctx.fillStyle = css(mix(mix(green, [255, 240, 170], 0.28), pal.fog, fogK), 0.85);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.lineTo(base.x + wdt, base.y);
        ctx.closePath(); ctx.fill();
      }
    } else if (kind === 'house') {
      const base = proj(o.x, o.y, o.z);
      if (!base) continue;
      const s = o.s * base.s;
      if (s < 0.8) continue;
      const walls = [[244, 230, 200], [238, 206, 170], [210, 224, 238], [246, 214, 214]][Math.floor(o.wall * 4) % 4];
      const roofs = [[178, 72, 54], [140, 58, 48], [90, 104, 128], [196, 116, 60]][Math.floor(o.roof * 4) % 4];
      const wdt = s * 1.5, hgt = s * 0.95;
      ctx.fillStyle = css(mix(walls, pal.fog, fogK));
      ctx.fillRect(base.x - wdt / 2, base.y - hgt, wdt, hgt);
      ctx.fillStyle = css(mix(roofs, pal.fog, fogK));
      ctx.beginPath();
      ctx.moveTo(base.x - wdt * 0.62, base.y - hgt);
      ctx.lineTo(base.x, base.y - hgt - s * 0.72);
      ctx.lineTo(base.x + wdt * 0.62, base.y - hgt);
      ctx.closePath(); ctx.fill();
      if (pal.warm > 0.35 && s > 3) { // lit windows at dusk
        ctx.fillStyle = `rgba(255,205,110,${pal.warm})`;
        ctx.fillRect(base.x - wdt * 0.28, base.y - hgt * 0.62, Math.max(2, s * 0.2), Math.max(2, s * 0.24));
        ctx.fillRect(base.x + wdt * 0.1, base.y - hgt * 0.62, Math.max(2, s * 0.2), Math.max(2, s * 0.24));
      }
    } else if (kind === 'light') {
      const base = proj(o.x, o.y, o.z), top = proj(o.x, o.y + 54, o.z);
      if (!base || !top) continue;
      const wdt = clamp(7 * base.s, 1.5, 26);
      for (let i = 0; i < 5; i++) {
        const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
        const w0 = wdt * (1 - i * 0.09);
        ctx.fillStyle = css(mix(i % 2 ? [204, 64, 52] : [248, 244, 236], pal.fog, fogK));
        ctx.fillRect(base.x - w0 / 2, y1, w0, y0 - y1 + 1);
      }
      // Rotating beam + lamp glow.
      const ang = st.time * 0.7 + o.phase;
      const beam = 0.25 + pal.warm * 0.75;
      const bx = top.x + Math.cos(ang) * clamp(240 * base.s * 8, 30, 320);
      const by = top.y + Math.sin(ang) * 14;
      const g = ctx.createLinearGradient(top.x, top.y, bx, by);
      g.addColorStop(0, `rgba(255,236,170,${0.5 * beam})`);
      g.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - 3); ctx.lineTo(bx, by - 16); ctx.lineTo(bx, by + 16); ctx.lineTo(top.x, top.y + 3);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(top.x, top.y, clamp(4.5 * base.s * 4, 2, 9), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,240,190,${0.55 + pal.warm * 0.45})`; ctx.fill();
    } else if (kind === 'boat') {
      const bob = Math.sin(st.time * 1.3 + o.x * 0.01) * 0.8;
      const base = proj(o.x, bob, o.z);
      if (!base) continue;
      const s = o.s * base.s;
      if (s < 1) continue;
      // Wake.
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - fogK)})`;
      ctx.lineWidth = Math.max(1, s * 0.12);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x - Math.sin(o.heading) * s * 3.4, base.y + s * 0.5); ctx.stroke();
      // Hull.
      ctx.fillStyle = css(mix([[150, 70, 50], [60, 90, 140], [240, 240, 235]][Math.floor(o.hue * 3) % 3], pal.fog, fogK));
      ctx.beginPath();
      ctx.moveTo(base.x - s, base.y - s * 0.28);
      ctx.lineTo(base.x + s, base.y - s * 0.28);
      ctx.lineTo(base.x + s * 0.7, base.y + s * 0.22);
      ctx.lineTo(base.x - s * 0.7, base.y + s * 0.22);
      ctx.closePath(); ctx.fill();
      if (o.sail) {
        ctx.fillStyle = css(mix([252, 250, 244], pal.fog, fogK), 0.96);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - s * 0.3);
        ctx.lineTo(base.x, base.y - s * 2.1);
        ctx.lineTo(base.x + s * 0.85, base.y - s * 0.3);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = css(mix([240, 200, 120], pal.fog, fogK), 0.9);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - s * 0.3);
        ctx.lineTo(base.x, base.y - s * 1.7);
        ctx.lineTo(base.x - s * 0.65, base.y - s * 0.3);
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

// Glowing target rings; the active one pulses gold, cleared ones fade green.
function drawRings(ctx, st, pal, proj) {
  if (!st.course) return null;
  let activeInfo = null;
  const rings = st.course.rings;
  // Draw far rings first.
  const order = rings.map((r, i) => ({ r, i, d: Math.hypot(r.x - st.plane.x, r.z - st.plane.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { r, i } of order) {
    const cleared = i < st.ringIndex, active = i === st.ringIndex;
    const s = Math.sin(r.heading), c = Math.cos(r.heading);
    const right = [c, -s]; // ring plane faces its heading
    const pts = [];
    const N = 40;
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2;
      const x = r.x + right[0] * Math.cos(a) * r.r;
      const z = r.z + right[1] * Math.cos(a) * r.r;
      const y = r.y + Math.sin(a) * r.r;
      const q = proj(x, y, z);
      if (!q) { pts.length = 0; break; }
      pts.push(q);
    }
    const centre = proj(r.x, r.y, r.z);
    if (active && centre) {
      activeInfo = { x: centre.x, y: centre.y, dist: Math.hypot(r.x - st.plane.x, r.y - st.plane.y, r.z - st.plane.z), kind: 'ring' };
    }
    if (pts.length < 3) continue;
    const pulse = active ? 0.75 + 0.25 * Math.sin(st.time * 4) : 1;
    const col = cleared ? 'rgba(110,230,160,' : active ? 'rgba(255,196,64,' : 'rgba(140,210,255,';
    const width = clamp((centre ? centre.s : 0.01) * (active ? 7 : 4.5), 1.5, 15);
    // Halo pass, then bright core, then lantern beads around the hoop.
    for (const [wMul, alpha] of [[3.2, 0.16], [1.7, 0.35], [1, 0.95]]) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const q of pts) ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = `${col}${alpha * pulse * (cleared ? 0.45 : 1)})`;
      ctx.lineWidth = width * wMul;
      ctx.stroke();
    }
    if (!cleared) {
      for (let k = 0; k < 12; k++) {
        const q = pts[Math.floor((k / 12) * N)];
        const rr = clamp(width * 0.85, 1.4, 7);
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, rr * 2.6);
        g.addColorStop(0, `rgba(255,230,160,${0.9 * pulse})`);
        g.addColorStop(1, 'rgba(255,190,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q.x, q.y, rr * 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (active && centre) {
      // Chevron bobbing above the active ring.
      const bob = Math.sin(st.time * 3) * 6;
      const topY = Math.min(...pts.map((q) => q.y));
      ctx.fillStyle = 'rgba(255,214,90,0.95)';
      ctx.beginPath();
      ctx.moveTo(centre.x, topY - 14 + bob);
      ctx.lineTo(centre.x - 13, topY - 34 + bob);
      ctx.lineTo(centre.x + 13, topY - 34 + bob);
      ctx.closePath(); ctx.fill();
    }
  }
  // When rings are done, the target is the runway.
  if (st.ringIndex >= rings.length && st.course) {
    const rw = RUNWAYS[st.course.runway];
    const q = proj(rw.x, rw.alt + 10, rw.z);
    if (q) activeInfo = { x: q.x, y: q.y, dist: Math.hypot(rw.x - st.plane.x, rw.z - st.plane.z), kind: 'runway' };
  }
  void pal;
  return activeInfo;
}

function drawClouds(ctx, st, pal, proj) {
  const items = CLOUDS.map((c) => {
    const x = c.x + ((st.time * 6 + 8000) % 16000) - 8000 * 0; // gentle drift handled by wrap below
    return { c, x, d: Math.hypot(c.x - st.plane.x, c.z - st.plane.z) };
  }).filter((o) => o.d < 9000).sort((a, b) => b.d - a.d);
  for (const { c } of items) {
    const driftX = c.x + Math.sin(st.time * 0.01 + c.seed) * 60;
    const base = proj(driftX, c.y, c.z);
    if (!base) continue;
    const s = c.s * base.s;
    if (s < 6 || base.x < -s * 2 || base.x > W + s * 2) continue;
    const fogK = clamp(base.z / 9000, 0, 0.75);
    for (let i = 0; i < c.puffs; i++) {
      const ox = (noise(c.seed + i * 3.7, 1) - 0.5) * s * 1.7;
      const oy = (noise(c.seed + i * 5.1, 2) - 0.5) * s * 0.34;
      const r = s * (0.34 + noise(c.seed + i, 3) * 0.3);
      const top = mix([255, 255, 255], pal.skyLow, pal.warm * 0.55);
      const g = ctx.createRadialGradient(base.x + ox, base.y + oy - r * 0.3, r * 0.1, base.x + ox, base.y + oy, r);
      g.addColorStop(0, css(mix(top, pal.fog, fogK), 0.88));
      g.addColorStop(0.75, css(mix(mix(top, [190, 205, 225], 0.45), pal.fog, fogK), 0.55));
      g.addColorStop(1, css(pal.fog, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(base.x + ox, base.y + oy, r * 1.35, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawBirds(ctx, st, proj) {
  ctx.strokeStyle = 'rgba(30,40,60,0.8)';
  ctx.lineWidth = 2;
  for (const flock of BIRDS) {
    for (let i = 0; i < flock.n; i++) {
      const a = st.time * flock.speed + flock.phase + i * 0.35;
      const x = flock.cx + Math.cos(a) * flock.r + (i % 3) * 16;
      const z = flock.cz + Math.sin(a) * flock.r + Math.floor(i / 3) * 16;
      const y = flock.cy + Math.sin(st.time * 0.9 + i) * 6;
      const q = proj(x, y, z);
      if (!q || q.z > 2600) continue;
      const s = clamp(9 * q.s * 3.2, 2, 10);
      const flap = Math.sin(st.time * 9 + i * 1.7) * s * 0.55;
      ctx.beginPath();
      ctx.moveTo(q.x - s, q.y - flap);
      ctx.quadraticCurveTo(q.x - s * 0.4, q.y + s * 0.25, q.x, q.y);
      ctx.quadraticCurveTo(q.x + s * 0.4, q.y + s * 0.25, q.x + s, q.y - flap);
      ctx.stroke();
    }
  }
}
