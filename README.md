# THE FAKE AI — Phase 0

A first-person psychological sci-fi thriller benchmark and rendering foundation, built with Three.js, TypeScript, and Vite. Phase 0 establishes ECHO's reception and corridor, first-person movement, procedural materials, quality presets, and a live performance HUD.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite and click the viewport to lock the pointer.

## Controls

- `WASD` or arrow keys: move
- Mouse: look around
- `Shift`: sprint
- `C`: toggle crouch
- `1` / `2` / `3`: switch quality preset
- `Esc`: release the pointer

## Quality presets

- `1` — Android / Low: reduced resolution, shadows and bloom disabled
- `2` — Laptop Balanced: native resolution, cached 2048px shadows, subtle bloom
- `3` — PC Ultra: up to 1.5x device pixel ratio, cached 2048px shadows, stronger bloom

The defaults prioritize a stable 60 FPS on integrated graphics. Performance varies with browser and driver.
