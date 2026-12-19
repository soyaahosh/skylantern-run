// world.js — the seeded archipelago: islands, terrain height, towns, trees,
// boats, lighthouses, runways and the three ring courses. Pure data + maths;
// nothing here draws. Coordinates: x east, y up (metres), z north. Heading 0
// faces north (+z), increasing clockwise seen from above (compass-style).

/** Deterministic PRNG so every visit (and every screenshot) sees the same world. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small value-noise field (hash of integer lattice, smooth interpolation). */
function hash2(x, z) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, z) => noise(x, z) * 0.6 + noise(x * 2.7, z * 2.7) * 0.28 + noise(x * 6.1, z * 6.1) * 0.12;

// Each island is a gaussian dome with a biome that drives its colours.
// `h` is peak height in metres, `r` the dome radius.
export const ISLANDS = [
  { x: 0,     z: 0,     r: 1500, h: 210, biome: 'green',  name: 'Lantern Isle' },
  { x: -2600, z: 1900,  r: 1200, h: 150, biome: 'green',  name: 'Palm Cay' },
  { x: 2400,  z: 2300,  r: 1350, h: 330, biome: 'snow',   name: 'Frostpeak' },
  { x: 3300,  z: -600,  r: 1250, h: 190, biome: 'desert', name: 'Ember Dunes' },
  { x: -3100, z: -1500, r: 1400, h: 260, biome: 'green',  name: 'Mistwood' },
  { x: 400,   z: 4300,  r: 1500, h: 300, biome: 'snow',   name: 'North Crown' },
  { x: -900,  z: -3900, r: 1300, h: 170, biome: 'desert', name: 'Saffron Shoal' },
  { x: 4200,  z: 3400,  r: 1100, h: 140, biome: 'green',  name: 'Gull Rock' },
  { x: -4600, z: 600,   r: 1000, h: 120, biome: 'green',  name: 'Turtle Atoll' },
  { x: 1500,  z: -3300, r: 1150, h: 230, biome: 'green',  name: 'Harbour Town Isle' },
];

// Runways sit on flattened pads; heading is the landing direction.
export const RUNWAYS = [
  { x: 120,   z: -350,  heading: 0.15,          len: 620, wid: 46, alt: 26, name: 'Lantern Field' },
  { x: 2350,  z: 1750,  heading: Math.PI * 0.72, len: 560, wid: 44, alt: 58, name: 'Frostpeak Strip' },
  { x: 1550,  z: -3050, heading: -0.5,           len: 600, wid: 46, alt: 34, name: 'Harbour Town' },
  { x: -2750, z: 1550,  heading: 1.1,            len: 540, wid: 42, alt: 30, name: 'Palm Cay' },
];

/** Terrain height (metres above sea) at a world point. */
export function heightAt(x, z) {
  let h = -14; // seabed
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 4.5) continue;
    const dome = isl.h * Math.exp(-d2 * 1.65);
    const rough = (fbm(x * 0.0016 + isl.x * 0.01, z * 0.0016) - 0.5) * isl.h * 0.55 * Math.min(1, dome / 60);
    h = Math.max(h, dome + rough - 6);
  }
  // Flatten a pad around each runway so landings are fair.
  for (const rw of RUNWAYS) {
    const dx = x - rw.x, dz = z - rw.z;
    const s = Math.sin(rw.heading), c = Math.cos(rw.heading);
    const along = dx * s + dz * c, across = dx * c - dz * s;
    const da = Math.max(0, Math.abs(along) - rw.len * 0.62);
    const dc = Math.max(0, Math.abs(across) - rw.wid * 1.6);
    const d = Math.hypot(da, dc);
    if (d < 260) {
      const t = d / 260, k = t * t * (3 - 2 * t);
      h = rw.alt + (h - rw.alt) * k;
    }
    // Approach corridor: cap terrain under the glidepath so finals are fair.
    if (along < -rw.len / 2 && along > -rw.len / 2 - 1150 && Math.abs(across) < 240) {
      const cap = rw.alt + (-along - rw.len / 2) * 0.085 + 4;
      const side = 1 - Math.abs(across) / 240;
      if (h > cap) h = cap + (h - cap) * (1 - side * side);
    }
  }
  return h;
}

/** Biome of the island dominating a point (for terrain colouring). */
export function biomeAt(x, z) {
  let best = null, bestV = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const v = isl.h * Math.exp(-((dx * dx + dz * dz) / (isl.r * isl.r)) * 1.65);
    if (v > bestV) { bestV = v; best = isl; }
  }
  return best ? best.biome : 'green';
}

// ---- Scenery objects, scattered once from the seed -------------------------
const rand = rng(20261219);
export const TREES = [], HOUSES = [], LIGHTHOUSES = [], BOATS = [], CLOUDS = [], BIRDS = [];

for (const isl of ISLANDS) {
  const treeCount = isl.biome === 'green' ? 260 : isl.biome === 'snow' ? 110 : 26;
  for (let i = 0; i < treeCount; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    const y = heightAt(x, z);
    if (y < 4 || y > isl.h * 0.72) continue;
    TREES.push({ x, y, z, s: 9 + rand() * 13, hue: rand(), pine: isl.biome !== 'desert' });
  }
  // A little town on the gentler shore of most islands.
  if (isl.biome !== 'snow' || isl.name === 'Frostpeak') {
    const baseA = rand() * Math.PI * 2;
    for (let i = 0; i < 42; i++) {
      const a = baseA + (rand() - 0.5) * 0.9, d = isl.r * (0.42 + rand() * 0.3);
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const y = heightAt(x, z);
      if (y < 3 || y > 90) continue;
      HOUSES.push({ x, y, z, s: 10 + rand() * 12, rot: rand() * Math.PI, wall: rand(), roof: rand() });
    }
  }
  // Lighthouse on a headland.
  const la = rand() * Math.PI * 2;
  for (let d = isl.r * 0.95; d > isl.r * 0.3; d -= 60) {
    const x = isl.x + Math.cos(la) * d, z = isl.z + Math.sin(la) * d;
    const y = heightAt(x, z);
    if (y > 6 && y < 70) { LIGHTHOUSES.push({ x, y, z, phase: rand() * 9 }); break; }
  }
}
for (let i = 0; i < 46; i++) {
  const x = (rand() - 0.5) * 11000, z = (rand() - 0.5) * 11000;
  if (heightAt(x, z) > -4) continue;
  BOATS.push({ x, z, heading: rand() * Math.PI * 2, s: 12 + rand() * 16, sail: rand() > 0.45, hue: rand() });
}
for (let i = 0; i < 90; i++) {
  CLOUDS.push({
    x: (rand() - 0.5) * 16000, y: 520 + rand() * 620, z: (rand() - 0.5) * 16000,
    s: 160 + rand() * 340, puffs: 4 + Math.floor(rand() * 5), seed: rand() * 100,
  });
}
for (let i = 0; i < 7; i++) {
  BIRDS.push({ cx: (rand() - 0.5) * 6000, cy: 180 + rand() * 220, cz: (rand() - 0.5) * 6000, r: 140 + rand() * 260, speed: 0.05 + rand() * 0.06, phase: rand() * 9, n: 5 + Math.floor(rand() * 6) });
}

// ---- Courses ---------------------------------------------------------------
// Each course: start pose, a chain of glowing rings, then land on `runway`.
// Ring headings face the incoming pilot so the hoop reads as a circle.
function ring(x, y, z, heading) { return { x, y, z, heading, r: 34 }; }

export const COURSES = [
  {
    name: 'Course 1 · Lantern Dawn', par: 150, day: 0.30, wind: 3,
    start: { x: -150, y: 300, z: -1900, heading: 0.12 },
    rings: [
      ring(60, 300, -900, 0.1), ring(420, 360, 150, 0.35), ring(-260, 430, 1050, -0.5),
      ring(-1150, 380, 1450, -1.1), ring(-2050, 320, 1650, -1.35),
    ],
    runway: 3, // Palm Cay
    brief: 'Five lantern rings north-west to Palm Cay. Gentle wind, dawn light.',
  },
  {
    name: 'Course 2 · Frostpeak Crossing', par: 210, day: 0.52, wind: 6,
    start: { x: -2400, y: 380, z: 900, heading: 1.25 },
    rings: [
      ring(-1250, 430, 1250, 1.3), ring(-150, 520, 1750, 1.15), ring(950, 640, 2150, 1.05),
      ring(1750, 700, 2650, 0.6), ring(2550, 620, 2900, 1.9), ring(2900, 500, 2250, 2.6),
    ],
    runway: 1, // Frostpeak Strip
    brief: 'Climb over the snow dome, mind the crosswind, land high at Frostpeak.',
  },
  {
    name: 'Course 3 · Ember Dusk Run', par: 240, day: 0.82, wind: 8,
    start: { x: 500, y: 360, z: 800, heading: 1.5 },
    rings: [
      ring(1600, 420, 250, 1.65), ring(2700, 380, -350, 1.8), ring(3250, 330, -1250, 2.7),
      ring(2400, 300, -2150, -2.2), ring(1850, 260, -2700, -2.7),
    ],
    runway: 2, // Harbour Town
    brief: 'Dusk over the Ember Dunes, lanterns lit, harbour lights to guide you in.',
  },
];
