# Skylantern Run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/soyaahosh/skylantern-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/soyaahosh/skylantern-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A lantern-laden prop plane, a seeded island archipelago, and a festival that
starts at dusk. Thread the glowing target rings over coast, snow peaks and
ember dunes, ride the wind, mind the stall — then land the lanterns on the
destination runway before the clock runs out.

Built for the make.fun best-flight-game competition. Plain static files, no
build step, no libraries, no network requests: every pixel (terrain
heightfield, towns, lighthouses, boats, clouds, birds, the aircraft and its
lit instruments) and every sound (prop engine, wind, chimes) is generated in
code with Canvas 2D and WebAudio.

## How to play

Pick a course on the title screen and take off:

1. **Lantern Dawn** — five rings north-west over the coast to Palm Cay.
2. **Frostpeak Crossing** — climb over the snow dome in a crosswind, land high.
3. **Ember Dusk Run** — sunset over the desert, harbour lights to guide you in.

Fly through each gold ring (dead-centre passes and combos score more, every
ring adds 6 seconds), then follow the beacon and land on the marked runway —
aligned, slow, and gentle. Touching down at the wrong strip is a touch-and-go;
hitting terrain, water, or running out of time ends the flight. Watch your
airspeed in climbs: stall too hard and the nose drops with a warning klaxon.
Wind drifts you sideways all the while — check the minimap.

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ or W / S | pitch up / down |
| ← / → or A / D | roll (bank to turn) |
| Q / E | rudder yaw |
| Shift / Ctrl (or C) | throttle up / down |
| Mouse wheel | throttle trim |
| Hold mouse / touch and drag | steer toward the pointer |
| 1 · 2 · 3, Enter | choose course, take off |
| P / Esc | pause |
| R | restart course |
| M | mute |

## Layout

```
game/index.html        page shell (fullscreen canvas)
game/src/main.js       game loop, flight model, courses, screens, ?shot= poses
game/src/world.js      seeded archipelago: islands, terrain, towns, runways, courses
game/src/render.js     perspective projection, terrain mesh, sky, rings, scenery
game/src/plane.js      aircraft sprite + instrument HUD (compass, gauges, minimap)
game/src/input.js      keyboard + hold-to-steer pointer
game/src/audio.js      synthesised engine / wind / chime audio
main.ts                dossier builder (hands game/ + screenshots/ to the judge)
serve.ts               local static server: `node serve.ts` → http://localhost:8080
shots.json             deterministic screenshot poses (?shot=start|play|ring|land)
screenshots/           1280×800 captures of those poses
```

Run locally with `node serve.ts`, then open http://localhost:8080.
