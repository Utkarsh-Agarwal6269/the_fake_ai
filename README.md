# THE FAKE AI — Research Facility

A multi-floor psychological sci-fi research facility prototype built with Three.js r187, TypeScript, and Vite. Explore Reception, the Cognitive Testing and Observation Mezzanine, and the B1 data center; investigate anomalies, solve security locks, and communicate with ECHO.

## Run locally

```sh
npm ci
npm run dev
```

The cursor remains free. Quality settings, visited floors, evidence, photographs, dialogue, unlocked doors, and behavioural state are saved in browser storage.

## Controls

- `WASD` / arrows: move; drag with left or right mouse: orbit-look; `Shift`: sprint; `Ctrl`: crouch
- `V`: toggle third-person / first-person articulated hands; `E` or click an object: interact
- `Tab`: investigation tablet; `F`: anomaly camera (click to capture)
- `C`: ECHO communications; `M`: mute ambience; `ELEVATOR`: choose B1, F01, or F02
- `1` / `2` / `3`: quality preset; `FPS`: toggle performance readout

The tablet's Facility Map tab switches between three live floor blueprints. Touch devices show a movement stick, touch-look, and on-screen interaction, tablet, camera, and comms buttons.

## GitHub Pages

Pushes to `main` build and deploy the site through `.github/workflows/deploy.yml`.
