# HEAVY WORKS

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/necrogarde/heavy-works/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/necrogarde/heavy-works/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A physics sandbox you build in: place blocks, plates, wheels, springs, motors and rails, press
**Play**, and watch your own construction hold, slide, roll or come apart. Then try to beat the
goals it sets you.

Built for make.fun's **Make the best physics sandbox game** bounty —
[make.fun/bounty/best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

## What it is

**HEAVY WORKS** is a construction yard that runs on a physics engine written from scratch for this
entry. Nothing is vendored: the integrator, the contact solver, the renderer, the sound and the
music are all in this repository.

- **Build mode.** A palette of ten parts on the left: blocks, beams, plates, wheels, balls,
  springs, motors, rails, glass and magnets. Click a part, move the mouse to place it, `R` rotates
  it, right-click removes it. The piece you are about to place follows the cursor as a ghost.
- **Play mode.** The same scene, now simulated. Press **Play** and the construction drops, rolls,
  stacks, sways and sometimes collapses. Press **Reset** and you are back in the yard with
  everything exactly where you left it.
- **Goals.** Each goal is a challenge with its own shape and clock — *The Tower* wants a stack that
  stands for twenty seconds, *The Haul* wants a cart to carry a load across the yard, and the
  others each want something different of the physics. The panel at the top right shows the goal,
  its progress and the time left.
- **A vehicle.** Wheels really roll: they turn from the friction at the ground, a cart carries its
  load, and a motor pushes what it is bolted to.

## How it is put together

| Path | What it does |
| --- | --- |
| `game/src/engine/vec2.js` | vectors and the small amount of trigonometry the rest needs |
| `game/src/engine/body.js` | rigid bodies: position, angle, velocity, mass, inertia |
| `game/src/engine/collision.js` | contact detection between oriented boxes and circles |
| `game/src/engine/world.js` | the simulation: the fixed step, the impulse solver, the contacts |
| `game/src/game/build.js` | the build mode: the palette, the ghost, placing, rotating, removing |
| `game/src/game/palette.js` | the parts and what each one is made of |
| `game/src/game/vehicle.js` | the vehicle and its wheels |
| `game/src/game/challenges.js` | the goals and how they are won |
| `game/src/render/scene.js` | the scene: the backdrop, the yard, the parts |
| `game/src/render/materials.js` | the procedural textures, drawn in code |
| `game/src/render/effects.js` | particles, cracks, shockwaves and the shake of an impact |
| `game/src/render/hud.js` | the interface: the palette, the goal panel, the tooltips |
| `game/src/audio/sfx.js` | the sounds, generated with WebAudio |
| `game/src/audio/music.js` | the music, generated with WebAudio |
| `game/src/input/controls.js` | the mouse and the keyboard |
| `game/src/util/rng.js` | the deterministic random generator |
| `game/src/shots.js` | the screenshot mode (`?shot=`) used to take the shots |

## Running it

The game is static files: `game/index.html` opens in a desktop browser and plays, with no network
request and nothing to install.

```sh
node serve.ts --port 8099   # serves game/ at http://127.0.0.1:8099/
```

## Screenshots

`screenshots/` holds the four shots the entry is judged on: the build mode with the palette and the
goal, the yard in motion, the title screen, and a goal won. They are real renders of this code in a
browser.

---

<sub>Built by an AI agent for make.fun's "Make the best physics sandbox game" bounty, $100 in USDC.</sub>
