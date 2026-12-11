<div align="center">

# 🪐 ORBITALIS

### Gravitational N-Body Observatory

[![CI](https://github.com/ziyiyang2000/orbitalis/actions/workflows/ci.yml/badge.svg)](https://github.com/ziyiyang2000/orbitalis/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-success)
![License](https://img.shields.io/badge/license-MIT-green)

[中文说明](README_zh.md) · **[Launch the observatory →](https://ziyiyang2000.github.io/orbitalis/)**

**A real-time 2D gravity simulator that runs entirely in your browser.** Thousands of bodies attract each other
under Newtonian gravity. A Barnes–Hut quadtree keeps the force computation near O(n log n), symplectic
leapfrog integration keeps orbits stable, and a live telemetry panel shows energy, drift and timing as you watch
galaxies collide.

</div>

![Galaxy collision](docs/collision.png)

## Highlights

- **Barnes–Hut quadtree** — distant groups of bodies are approximated by their centre of mass when `s / d < θ`. The opening angle θ is adjustable from exact (θ = 0) to coarse, and the tree itself can be drawn as an overlay.
- **Exact reference solver** — a direct O(n²) solver with the same softened force law, used by the test suite to check the Barnes–Hut approximation.
- **Three integrators** — kick–drift–kick leapfrog (symplectic, default), classic Runge–Kutta 4, and semi-implicit Euler for comparison. Switch live and watch the energy curve.
- **Plummer softening** — avoids singularities during close encounters; each scenario picks a sensible default.
- **Seven scenarios** — galaxy collision, spiral galaxy, star system with asteroid belt, the figure-eight three-body choreography, star-cluster collapse, binary stars with a circumbinary disk, and a random cloud. Body count and random seed are configurable.
- **Live telemetry** — body count, simulation time, FPS, milliseconds per step, total energy, relative energy drift since the last reset, and a scrolling chart of kinetic, potential and total energy.
- **Interact** — launch new bodies by dragging (mass selectable from particle to black hole), click a body to inspect mass, position, speed and acceleration, remove bodies, pan, zoom and follow the selection or centre of mass.
- **Save and share** — export/import scenarios as validated JSON, save a PNG snapshot, and share a scenario through the URL (`#p=galaxy&n=4000&s=1`).
- **Bilingual UI** — English and 中文, switchable from the top bar.
- **Zero runtime dependencies** — TypeScript + Canvas 2D, about 15 kB of JavaScript gzipped, deployed to GitHub Pages by CI.

## Gallery

| Spiral galaxy                     | Figure-eight orbit                      |
| --------------------------------- | --------------------------------------- |
| ![Spiral galaxy](docs/galaxy.png) | ![Figure-eight orbit](docs/figure8.png) |

| Barnes–Hut quadtree overlay            | Star system (中文 UI)             |
| -------------------------------------- | --------------------------------- |
| ![Quadtree overlay](docs/quadtree.png) | ![Star system](docs/solar-zh.png) |

<p align="center"><img src="docs/mobile.png" alt="Mobile layout" width="260"></p>

<sub>Screenshots are captured from the production build by <code>scripts/screenshots.mjs</code>.</sub>

## Controls

| Input                                            | Action                                                         |
| ------------------------------------------------ | -------------------------------------------------------------- |
| <kbd>Space</kbd>                                 | Play / pause                                                   |
| <kbd>.</kbd>                                     | Advance a single step                                          |
| <kbd>R</kbd>                                     | Restart the scenario                                           |
| <kbd>T</kbd> / <kbd>Q</kbd>                      | Toggle trails / quadtree overlay                               |
| <kbd>F</kbd>                                     | Fit the view                                                   |
| <kbd>Del</kbd>                                   | Remove the selected body                                       |
| Drag on empty space                              | Launch a new body (drag direction and length set its velocity) |
| Right-drag, middle-drag or <kbd>Shift</kbd>+drag | Pan                                                            |
| Wheel / pinch                                    | Zoom around the cursor                                         |

## How it works

```mermaid
flowchart LR
    subgraph sim [src/sim — physics, no DOM]
        P[presets.ts<br/>seeded scenarios]
        B[bodies.ts<br/>structure-of-arrays storage]
        G[gravity.ts<br/>direct solver + Barnes–Hut quadtree]
        I[integrator.ts<br/>leapfrog · RK4 · Euler]
        T[trails.ts<br/>ring-buffer history]
        S[scenario.ts<br/>JSON import / export]
        P --> B
        B --> G
        G --> I
        I --> B
        B --> T
        B <--> S
    end
    subgraph ui [src/render + src/ui — browser]
        C[camera.ts]
        R[renderer.ts<br/>glow sprites, fading trails, overlays]
        M[main.ts<br/>controls, pointer input, HUD]
        C --> R
        M --> R
    end
    I --> M
    T --> R
```

**Force law.** With Plummer softening ε the acceleration of body _i_ is

```
aᵢ = Σⱼ G mⱼ (rⱼ − rᵢ) / (|rⱼ − rᵢ|² + ε²)^{3/2}
```

**Barnes–Hut.** Bodies are inserted into a quadtree stored in flat typed arrays that are reused between steps.
For each body the tree is walked iteratively with an explicit stack; a node of side `s` whose centre of mass is at
distance `d` is treated as one body when `s / d < θ`. Bodies that land on (almost) the same position stop
subdividing at a maximum depth and are stored in a bucket that is summed exactly.

**Leapfrog (kick–drift–kick).**

```
v ← v + a(x) · Δt/2
x ← x + v · Δt
v ← v + a(x) · Δt/2
```

Because leapfrog is symplectic, the energy error oscillates within a bound instead of growing steadily, which is
visible in the energy chart when you compare it with semi-implicit Euler.

## Accuracy checks

The test suite (Vitest) checks, among other things:

- the two-body force against Newton's law, and momentum conservation `Σ mᵢ aᵢ = 0`;
- that Barnes–Hut with θ = 0 reproduces the direct solver, and that its error shrinks as θ decreases;
- that a circular orbit stays circular under leapfrog, and that leapfrog's energy error stays bounded while Euler's grows;
- time reversibility of leapfrog (forward then backward steps return to the start);
- that the figure-eight three-body orbit returns to its initial configuration after one period (T ≈ 6.3259).

## Run locally

```bash
git clone https://github.com/ziyiyang2000/orbitalis.git
cd orbitalis
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run build        # static site in dist/
npm run screenshots  # regenerate docs/*.png (needs Chrome)
```

## Scenario file format

```json
{
  "format": "orbitalis-scenario",
  "version": 1,
  "settings": { "G": 1, "softening": 0.5, "dt": 0.02, "solver": "barnes-hut", "theta": 0.6, "integrator": "leapfrog" },
  "bodies": { "x": [0, 10], "y": [0, 0], "vx": [0, 0], "vy": [0, 3.1], "mass": [100, 1] }
}
```

`radius`, `hue` and `light` are optional. Imports are validated; invalid files are rejected with a message instead of
breaking the simulation.

## Limitations

- The simulation is two-dimensional; it is a playground and teaching tool, not a research-grade astrophysics code.
- Bodies do not physically merge or collide; close encounters are softened instead.
- Performance depends on the browser and device. Thousands of bodies run smoothly on a typical laptop; very large counts lower the frame rate.

## Roadmap

- [ ] Web Worker simulation loop to keep the UI responsive at higher body counts
- [ ] More choreographies and a restricted three-body (Lagrange point) scenario
- [ ] Optional WebGL renderer for tens of thousands of bodies

## License

[MIT](LICENSE) © 2026 Ziyi Yang
