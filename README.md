# Mumbai Drive

Learn to drive in South Mumbai (Colaba to Mumbai Central) before your real lessons. A browser game built with Three.js: manual clutch and gears or automatic, traffic signals and AI traffic, fines and earnings, missions, a garage with car wear and repair quotes. Works on laptop (keyboard or gamepad) and phone (touch controls).

Map data © OpenStreetMap contributors (ODbL).

## Build

```
npm ci
npm run build   # rebuilds game.js next to index.html
```

GitHub Pages serves the `main` branch root. When `src/` changes, `.github/workflows/build.yml` rebuilds `game.js` and commits it.
