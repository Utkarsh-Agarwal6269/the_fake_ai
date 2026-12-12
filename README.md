# THE FAKE AI — Milestone 1

A first-person psychological sci-fi thriller prototype built with Three.js r187, TypeScript, and Vite. Explore the bright Act I facility, investigate anomalies with the camera and tablet, and communicate with the persistent, rule-based ECHO dialogue engine.

## Run locally

```sh
npm ci
npm run dev
```

Click the viewport to lock the mouse. Quality settings, visited sectors, evidence, photographs, dialogue, and behavioural state are saved in browser storage.

## Controls

- `WASD` / arrows: move; mouse: look; `Shift`: sprint; `Ctrl`: crouch
- `E` or click while looking at an object: interact
- `Tab`: investigation tablet; `F`: anomaly camera (click to capture)
- `C` or `V`: ECHO communications; `M`: mute ambience
- `1` / `2` / `3`: quality preset; `FPS`: toggle performance readout

Touch devices show a movement stick, touch-look, and on-screen interaction, tablet, camera, and comms buttons.

## GitHub Pages

Pushes to `main` build and deploy the site through `.github/workflows/deploy.yml`.
