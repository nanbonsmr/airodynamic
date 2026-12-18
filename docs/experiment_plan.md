# Experiment Plan — SIT Physics 1 Wind Tower Lab

Six controlled experiments designed to test every architectural claim of the **Aerodynamic Buttressed Tower (Sheet A-101)** against the 3D Wind Simulator predictions.

Use a **digital anemometer** at tower mid-height to measure wind speed `v`, a **kitchen scale** for mass & ballast, and log every trial in the simulator's **Log** tab (export CSV for your report).

---

## Experiment 1: Buttress Effect on Tipping/Sliding Speed (Full Design vs Core Only)
- **Hypothesis**: The four flared buttresses increase the lever arm `L` from `5.1 cm` to `12.0 cm`, substantially raising `v_tip` even after accounting for the slightly larger frontal area `A`.
- **Constant variables**: Wind direction `0°`, surface table (`μ`), fan distance, sliding stop ON (for pure tipping).
- **Independent variable**: Structural configuration (`Full design` vs `Core only`).
- **Dependent variable**: Critical tipping wind speed `v_tip` (m/s).
- **Measurement**: Gradually raise fan speed (or move fan closer) in small steps until the leeward base begins to lift. Repeat 3 times per model.

| Trial | Model | m_total (g) | L (cm) | Predicted v_tip (m/s) | Measured v_tip (m/s) | % Diff |
|---|---|---|---|---|---|---|
| 1 | Full design | | 12.0 | | | |
| 2 | Core only | | 5.1 | | | |

---

## Experiment 2: Wind Direction — 0° Face-on vs 45° Diagonal Corner
- **Hypothesis**: At `45°`, the diagonal lever arm to the leeward corner pad increases by `≈ √2` (`12.0 cm → 17.0 cm`), raising `v_tip` despite a slightly larger diagonal silhouette area.
- **Constant variables**: `Full design`, ballast mass, fan height, sliding stop ON.
- **Independent variable**: Wind angle (`0°` vs `45°`).
- **Dependent variable**: Measured `v_tip` (m/s).

| Trial | Direction | Predicted A (cm²) | L (cm) | Predicted v_tip (m/s) | Measured v_tip (m/s) |
|---|---|---|---|---|---|
| 1 | 0° Face-on | | 12.0 | | |
| 2 | 45° Corner | | 17.0 | | |

---

## Experiment 3: Racking (X-Bracing Stiffness Test)
- **Hypothesis**: Adding diagonal X-bracing turns rectangular frames into rigid triangles, reducing horizontal roof deflection under the same sideways push force.
- **Constant variables**: Core frame geometry, push height (`y = 33 cm`), horizontal force direction.
- **Independent variable**: Bracing (`No bracing` vs `Full design`).
- **Dependent variable**: Lateral top deflection `Δx` (mm) measured with a ruler (or string + known weights over a table-edge pulley).

| Load F (N) | Unbraced Δx (mm) | Braced Δx (mm) | Reduction (%) | Simulator Assumed k_eff |
|---|---|---|---|---|
| 2.0 | | | | |
| 5.0 | | | | |
| 10.0 | | | | |

---

## Experiment 4: Venturi Channels — Open vs Closed
- **Hypothesis**: Leaving the vertical slots open lowers frontal area `A` and drag `F_D`, *but* Bernoulli suction inside the narrow channels may pull the core laterally. Test which effect dominates!
- **Constant variables**: `Full design` geometry, wind angle `0°`, total mass (use ultra-light paper/acetate strips to close channels).
- **Independent variable**: Venturi channels (`Open` vs `Closed`).
- **Dependent variable**: Critical `v_tip` (m/s) + qualitative airflow observation using **thread tufts or incense smoke** placed at the gap inlet.

| Condition | Thread / Smoke Observation | Predicted A (cm²) | Predicted v_tip (m/s) | Measured v_tip (m/s) |
|---|---|---|---|---|
| Open | | | | |
| Closed | | | | |

---

## Experiment 5: Ballast in Corner Pads vs Tipping Speed
- **Hypothesis**: Since `v_tip = √(2mgL / ρC_DAh_cp)`, tipping speed should scale linearly with `√m_total` when ballast is added symmetrically at the corner pads.
- **Constant variables**: `Full design`, wind angle `0°`, sliding stop ON.
- **Independent variable**: Symmetric coin ballast (`0 g`, `100 g`, `200 g`, `400 g`).
- **Dependent variable**: Measured `v_tip` (m/s). Plot `v_tip²` vs `m_total` — slope should be linear!

| Ballast (g) | m_total (g) | √m_total (√kg) | Predicted v_tip (m/s) | Measured v_tip (m/s) |
|---|---|---|---|---|
| 0 | | | | |
| 100 | | | | |
| 200 | | | | |
| 400 | | | | |

---

## Experiment 6: Base Width vs Tipping Speed
- **Hypothesis**: Widening the buttress base footprint directly increases `L` (`v_tip ∝ √L`).
- **Constant variables**: Height `36 cm`, core `9 × 9 cm`, total mass (add balancing coins if needed), wind angle `0°`.
- **Independent variable**: Two sets of buttress templates (`Base = 18 cm` vs `Base = 24 cm`).
- **Dependent variable**: Measured `v_tip` (m/s).

| Base Width (cm) | Lever Arm L (cm) | Predicted A (cm²) | Predicted v_tip (m/s) | Measured v_tip (m/s) |
|---|---|---|---|---|
| 18 | 9.0 | | | |
| 24 | 12.0 | | | |
