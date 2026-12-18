# SIT Physics 1 Report Template — Aerodynamic Buttressed Tower

**Team Members:** [Names]  
**Course:** SIT Physics 1 — *Design a Model Building to Withstand Wind*  
**Drawing Reference:** Sheet A-101 (`36 cm` tall, `24 × 24 cm` footprint)

---

## 1. Abstract
Summarize the objective (survive target airflow using minimal material), your structural concept (**Stability Through Structure**), key simulator predictions, measured experimental results, and the single most important takeaway.

## 2. Structural Concept & Physics Model
1. **Flared Buttresses**: Wide base increases restoring torque `τ_restore = m·g·L` without adding heavy upper mass. Diagonal `45°` wind hits a corner where `L` grows by `≈ √2`.
2. **X-Bracing**: Diagonal steel struts convert rectangular frames into rigid triangles, preventing parallelogram racking.
3. **Venturi Channels**: Open vertical slots reduce frontal area `A` and drag `F_D = ½ ρ C_D A v²`, while creating accelerated flow (`v_channel ≈ v·(A_in/A_gap)`) and Bernoulli pressure drops (`ΔP = ½ρ(v_channel² − v²)`).
4. **Aerodynamic Crown & Foundation Pads**: Swept horns smooth roof airflow; four corner pads carry loads straight to ground at maximum lever arm `L`.

## 3. Methodology & Equipment
- Model build details (36 cm hand-build foam board/balsa/skewers OR 215 mm 3D print)
- Fan / wind tunnel setup, anemometer calibration, digital scale accuracy, friction test (`μ`)
- Exported simulator CSV (`wind_simulator_trial_log.csv`)

## 4. Results & Simulator Comparison
Paste your data tables and plots from Experiments 1–6:
- **Drag Force vs Wind Speed** curve (noting `F_tip` and `F_slide` thresholds)
- **Preset Comparison** (`Full design`, `No bracing`, `Core only`, `Channels closed`) at `0°` and `45°`
- **Experimental Error Analysis**: Compare measured `v_tip`, `v_slide`, and racking deflections against simulator predictions. Explain discrepancies (fan turbulence, non-uniform wind profile, `C_D` estimate, real `h_cp`).

## 5. Limits of Scaling to a Real Building
A rigorous engineering report must explain why a 36 cm tabletop model does **not** scale linearly to a 72 m (1:200) skyscraper:

### 5.1 Square–Cube Law
When linear dimensions scale by factor `λ = 200`:
- Surface area & wind force scale by `λ²` (`40,000×`)
- Volume & self-weight mass scale by `λ³` (`8,000,000×`)
- Internal member stresses under self-weight grow linearly with `λ`, so real skyscrapers cannot simply be thickened proportionally — they require hollow structural sections, high-strength concrete, and lightweight curtain walls.

### 5.2 Reynolds Number (`Re = ρ v L / μ_air`)
- Because air density `ρ`, viscosity `μ_air`, and achievable fan speeds are similar at model scale while characteristic length `L` is `200×` smaller, the model experiences a **much lower Reynolds number** than the full-size tower.
- Boundary-layer separation, vortex shedding frequency (Strouhal number), and actual drag coefficient `C_D` can differ significantly between laminar-transitional model flow and fully turbulent skyscraper flow.

### 5.3 Real Wind Is Gusty & Faster With Height
- Our tabletop fan approximates uniform steady horizontal flow. Real atmospheric wind obeys a **logarithmic / power-law boundary layer profile** (much stronger near the top than ground level), shifting the real center of pressure `h_cp` upward!
- Real buildings experience **dynamic gusts, buffeting, and cross-wind vortex-induced vibration**, which can excite structural resonance (requiring tuned mass dampers in tall towers) rather than purely static rigid-body tipping.

### 5.4 Materials: Foam Board & Skewers vs Reinforced Concrete & Steel
- Foam board, balsa, acetate, and bamboo skewers have completely different elastic moduli (`E`), anisotropy (grain direction), yield strengths, creep behavior, and joint ductility than reinforced concrete and bolted/welded structural steel.
- Hand-glued joints can fail suddenly in tension/peel before member buckling occurs.

### 5.5 Foundation Boundary Conditions
- Our tabletop model simply **rests on a flat surface**, resisting overturning purely by gravity (`m·g·L`) and sliding purely by friction (`μ·m·g`).
- Real skyscrapers are **deeply anchored into soil or bedrock** using piles, caissons, or mat foundations capable of resisting uplift tension, shear, and lateral soil pressure — they fail by yielding, buckling, or soil bearing failure well before tipping rigidly as a solid block!

## 6. Conclusion & Design Recommendations
State what you would change in a second prototype (e.g., optimal flare exponent, base width, channel gap width, ballast distribution) supported strictly by your measurements.
