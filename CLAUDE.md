# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ArmWine AR is a browser-based WebAR experience hosted on Firebase. Users point their phone camera at an ArmWine wine bottle label to trigger an AR video overlay — the Armenian king on the label "comes alive" and tells their story (19 Crimes-style). No app install required; works directly in the browser.

Firebase project ID: `armwinear`

## Commands

```bash
# Local preview (serves with correct COOP/COEP headers — required for AR to work)
firebase serve

# Deploy to production
firebase deploy

# Deploy hosting only
firebase deploy --only hosting
```

There is no build step. Edit files directly and deploy.

## Architecture

### Page flow
- `index.html` — landing page (hero, "how kings speak" steps, wine card collection)
- `ar.html` — the live AR camera experience (MindAR + A-Frame)

### Script load order (critical)
`i18n.js` must load before `catalog.js` and `ar.js` — it sets the global `currentLang` and `window.applyLang` that the other scripts depend on. Both `catalog.js` and `ar.js` extend `applyLang` via a chain pattern:
```js
const _base = window.applyLang;
window.applyLang = function(lang) { _base(lang); /* own logic */ };
```

### AR pipeline (MindAR + A-Frame)
1. Label images in `assets/images/` are compiled into `assets/targets/targets.mind` by running `node --experimental-vm-modules compile-targets.mjs` (requires `mind-ar` and `@napi-rs/canvas` npm packages; the `canvas` package in node_modules has a shim that forwards to `@napi-rs/canvas` due to native build issues on Windows)
2. At runtime, `ar.html` loads `targets.mind` via `mindar-image-aframe.prod.js` (CDN) and A-Frame
3. **Target index order is critical**: compile order in `compile-targets.mjs` must match `TARGETS` array in `ar.js` and `id="target-N"` entities in `ar.html` (0 = AramLabel, 1 = PapLabel, 2 = TigranLabel)
4. Each target has a `<a-plane>` child with `material="shader: flat; src: #vidN"` — the video element is in `<a-assets>` and A-Frame creates a VideoTexture from it automatically
5. `targetFound`/`targetLost` events on each `<a-entity id="target-N">` drive `playTarget(idx)` / `stopTarget(idx)` in `ar.js`
6. MindAR is started manually via `scene.systems["mindar-image-system"].start()` after the `loaded` event (because `autoStart: false` in the scene attribute)

### Video pipeline (Firebase Storage)
- Videos are stored in Firebase Storage under `videos/`
- `manifest.json` in Firebase Storage lists all videos grouped by wine ID and language suffix (`_Eng`, `_Arm`, `_Rus`)
- `ar.js` fetches the manifest at runtime, filters by current language, and cycles through clips in numeric sort order
- If no language-specific clips exist, falls back to all clips for that wine

### Catalog (wine data)
- Live source: `catalog.json` in Firebase Storage (fetched by `catalog.js`)
- Offline fallback: `FALLBACK_WINES` array in `catalog.js`
- Keep both in sync when adding wines
- `catalog.json` in the repo root is the local copy for reference only

### i18n
All UI strings live in `js/i18n.js` in the `I18N` object (keys: `en`, `hy`, `ru`). HTML elements use `data-i18n="key"` attributes; `applyLang()` sets `innerHTML` on them. Language preference is persisted to `localStorage` under key `armwine_lang`.

## Critical Constraints

- **COOP/COEP headers** in `firebase.json` are required — MindAR uses SharedArrayBuffer (WASM), which requires `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` (or `require-corp`). Do not remove them.
- **AR only works on HTTPS or localhost** — opening `ar.html` via `file://` will fail (no camera access).
- **`targets.mind` is committed** and is 2MB. Regenerate it (using `compile-targets.mjs`) only when label images change. When adding a new wine label: add image to `assets/images/`, add entry to `TARGETS` in both `ar.js` and `compile-targets.mjs`, add a new `<a-entity id="target-N">` and `<video id="vidN">` in `ar.html`, then recompile.
- **Video autoplay on iOS** requires a prior user gesture — the "Start Experience" button on `index.html` satisfies this before navigating to `ar.html`.
- **`a-plane` aspect ratios** must match each label image's aspect ratio (width/height as A-Frame units). AramLabel = 1:1, PapLabel = 0.5578:1, TigranLabel = 0.5578:1.
