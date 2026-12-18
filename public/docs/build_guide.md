# Build Guide — Aerodynamic Buttressed Tower (Sheet A-101)

This guide covers building the **full-size 36 cm hand-build model** (for testing with a box fan/wind tunnel) and **3D-printing the 215 mm version** (scaled ≈0.6× to fit a 220 mm tall printer).

---

## 1. Full-Size 36 cm Hand-Build Plan

### Bill of Materials
- **5 mm foam board** (or 3–4 mm balsa sheet) — 4 flared buttresses + base frame beams
- **Clear acetate sheet** (OHP transparency) — glass curtain wall skin for the 9 × 9 cm central core
- **Bamboo skewers (2.5–3 mm dia.)** — steel X-bracing & horizontal tie struts across 4 levels
- **White masking/drafting tape & cardstock strips** — core mullions and floor bands
- **Heavy corrugated cardboard** — four 5 × 5 cm foundation pads (stack 3 layers per pad)
- **Coins (e.g. £1 / €1 / US quarters)** — removable ballast inside the corner foundation pads
- **PVA glue / low-temp hot glue**, craft knife, steel ruler, cutting mat

### Step-by-Step Assembly
1. **Print the 1:1 templates**: Open `docs/buttress_templates.svg` and print **Pages 1 & 2 at 100% scale** (disable "Fit to page"). Verify the blue **50.0 mm scale check bar** with a ruler.
2. **Join the full-size buttress pattern**: Overlap the dashed `y = 20 cm` and `y = 22 cm` lines between Page 1 and Page 2, then tape flat.
3. **Cut four identical buttresses**: Trace the curve onto foam board or balsa and cut 4 legs. Optionally laminate two 3 mm balsa layers for extra stiffness.
4. **Build the central core (9 × 9 × 34 cm)**:
   - Score and fold a 36 cm wide × 34 cm tall strip of blue-tinted acetate (or cardboard frame with acetate windows) into a 9 × 9 cm square prism.
   - Add crisp white cardstock bands every ~3.5 cm as floor lines and two vertical mullions per face.
   - Cap with a shallow peaked cardboard roof with diagonal X-ribs.
5. **Construct the foundation frame (24 × 24 cm outer footprint)**:
   - Cut four **5 × 5 cm** corner pads from stacked cardboard. Leave a small top tray/pocket on each pad to drop in coins.
   - Connect adjacent pads with perimeter grade beams (19 cm clear span) and run 4 diagonal beams into a 10 × 10 cm central square under the core.
6. **Mount the 4 flared buttresses on diagonals (NE, NW, SE, SW)**:
   - Glue each leg bottom flush onto its corner pad center (`±9.5 cm` in X and Z, so pad outer edges sit exactly at `±12 cm`).
   - Confirm the concave flare meets the core corner at `y = 22 cm`, rises parallel up to ~30 cm, and curls outward cleanly at `y = 36 cm`.
   - Leave the vertical **Venturi channels open** between each buttress and the core!
7. **Install bamboo skewer X-bracing**:
   - From `y ≈ 8 cm` up to the roof eave, mark **4 equal levels**.
   - Glue horizontal tie skewers first, then diagonal **X-braces** forming rigid triangles on all 4 faces (and add upper-core face X-bracing on the two side faces).
   - For Experiment 4 ("Channels closed"), tape removable thin cardstock/acetate strips inside the slots to close the Venturi gaps without changing mass significantly.

---

## 2. 3D Printing Settings (215 mm Model)

All four validated printable STLs in `export/` are **Z-up, in millimetres, closed watertight meshes with outward normals**, scaled to **215.0 mm tall** (5 mm headroom under a 220 mm Z-axis limit):
- `export/buttressed_tower_full_print_215mm.stl`
- `export/buttressed_tower_no_bracing_print_215mm.stl`
- `export/buttressed_tower_core_only_print_215mm.stl`
- `export/buttressed_tower_channels_closed_print_215mm.stl`

### Recommended Slicer Settings
| Setting | Value | Rationale |
|---|---|---|
| Layer height | 0.20 mm | Crisp diagonal X-braces & crown curl |
| Nozzle | 0.4 mm | Fine enough for 2 mm scaled struts |
| Walls / Perimeters | 3 | Rigid legs without excess upper mass |
| Infill | 10% gyroid | Keep CoM low and save filament |
| Supports | **Tree / Organic (touching buildplate)** | Supports outer horn overhang & horizontal braces |
| Bed adhesion | 6 mm brim | Prevents tall corners from lifting |
| Orientation | Flat on foundation pads (Z-up) | Already pre-oriented in exported STLs |

---

## 3. Weighing the Model & Adding Ballast

1. **Dry mass (`m_model`)**: Zero a digital kitchen scale (0.1 g resolution) and weigh the completed tower *without* coins. Record in the simulator's **Model Mass** slider.
2. **Center of mass check**: Carefully tilt/balance the tower on a pencil under two adjacent pads or a ruler edge to verify the real CoM height against the simulator estimate (`~0.36 × H` with buttresses, `~0.49 × H` core only).
3. **Adding coin ballast**: Stack identical coins symmetrically (same mass in all 4 corner pads) so the CoM stays centered. Weigh the total coins (`m_ballast`) and enter into the **Ballast** slider.
4. **Measuring friction μ**: Place the model on the exact test table, hook a light string to the base beams over a low-friction pulley (or pull gently with a spring scale), and record the horizontal force `F_slide` where it just begins moving: `μ = F_slide / (m_total · g)`.
