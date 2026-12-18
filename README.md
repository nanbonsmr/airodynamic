# Aerodynamic Buttressed Tower — 3D Wind Simulator & Model Pack

Interactive 3D wind simulator, validated 215 mm 3D-printable STL/GLB files, 1:1 cutting templates, Blender script, and SIT Physics 1 lab documentation for the **Aerodynamic Buttressed Tower (Sheet A-101)**.

## What's Inside

| Path | Description |
|---|---|
| `src/` | Interactive React + Three.js r0.170 wind simulator (served on port 3000) |
| `public/simulator.html` | **Standalone single-file HTML simulator** (Three.js r0.170 from CDN, no build step, works on GitHub Pages & phones) |
| `shared/buildTower.mjs` | Single shared `buildTower(THREE, params)` module used by web app and Node export script |
| `scripts/export-models.mjs` | Validates closed watertightness, positive signed volume, and `≤ 220 mm` height; exports all STLs & GLB |
| `scripts/generate-templates.mjs` | Generates `docs/buttress_templates.svg` (3× A4 pages, 1:1 full 36 cm & 215 mm print scale + coordinate table) |
| `scripts/blender_build_tower.py` | Blender Python script for the simplified hand-build model |
| `export/*.stl` | 4 printable STLs (`215 mm` tall, Z-up, mm): full, no bracing, core only, channels closed |
| `export/buttressed_tower.glb` | GLB binary model in meters for Blender |
| `docs/buttress_templates.svg` | Printable 1:1 A4 cutting templates for foam board / balsa |
| `docs/build_guide.md` | Full 36 cm hand-build guide + 215 mm print settings + weighing & ballast guide |
| `docs/experiment_plan.md` | 6 controlled physics experiments with constants, predictions & data tables |
| `docs/report_template.md` | Lab report template including scaling limits (square–cube law, Reynolds number, gusts, materials, anchored foundations) |

## Quick Commands

```bash
# Run interactive simulator locally
npm install
npm run dev

# Run unit tests (physics + watertight geometry checks)
npx tsx --test src/physics/windPhysics.test.ts

# Regenerate all validated 215 mm STL files & GLB
node scripts/export-models.mjs

# Regenerate 1:1 A4 SVG buttress cutting templates
node scripts/generate-templates.mjs

# Run Blender build script headless
blender --background --python scripts/blender_build_tower.py
```

## 3D Printing (220 mm Z-height Printer)

Every file in `export/` is pre-scaled to **215.0 mm tall** (≈0.6× of 36 cm), **Z-up**, in **millimetres**, and strictly verified for closed watertight geometry with positive signed volume:
- Layer height: `0.20 mm` · 3 perimeters · 10% gyroid infill · tree supports from buildplate · 6 mm brim.

## Publishing on GitHub Pages

Option A — **Full React Simulator** (`npm run build`): deploy the generated `dist/` folder directly to GitHub Pages (root `index.html` launches the full simulator).  
Option B — **Single-File Zero-Build Simulator**: copy `public/simulator.html` to your GitHub Pages branch and add a root `index.html` redirecting to `./simulator.html`:

```html
<!doctype html>
<meta http-equiv="refresh" content="0; url=./simulator.html" />
<a href="./simulator.html">Open Aerodynamic Buttressed Tower Wind Simulator</a>
```
