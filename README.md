# THE FAKE AI — Phases 0–2

A first-person psychological sci-fi thriller benchmark and rendering foundation, built with Three.js, TypeScript, and Vite. The reception and corridor now include first-person evidence inspection, ECHO responses, procedural facility ambience, touch controls, and persistent settings and evidence.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Click the viewport to lock the pointer on desktop; tap to look and use the on-screen controls on touch devices. Ambient audio starts after the first click or tap.

## Controls

- `WASD` or arrow keys: move
- Mouse: look around
- `Shift`: sprint
- `C`: toggle crouch
- `E` or click while looking at a highlighted object: inspect
- `M`: mute or unmute facility ambience
- `1` / `2` / `3`: switch quality preset
- `Esc`: release the pointer

Touch devices show a left movement stick, right-side drag look, and an inspect button. Settings and inspected evidence are saved locally in the browser.

## Quality presets

- `1` — Android / Low: reduced resolution, shadows and bloom disabled
- `2` — Laptop Balanced: native resolution, cached 2048px shadows, subtle bloom
- `3` — PC Ultra: up to 1.5x device pixel ratio, cached 2048px shadows, stronger bloom

The defaults prioritize a stable 60 FPS on integrated graphics. Performance varies with browser and driver.
