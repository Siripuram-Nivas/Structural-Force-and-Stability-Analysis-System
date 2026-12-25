# Presentation Demo — Triangular Truss

**File:** `sample_data/presentation_demo_truss.json`  
**Project Name:** `Presentation Demo — Triangular Truss`  
**Category:** `Determinate truss`  

---

## 1. Project Overview

**STRUCTURA — Structural Force and Stability Analysis System** is a linear-algebra engineering workbench for 2D pin-jointed trusses. It formulates the joint-equilibrium equations as a linear system $A X = b$, classifies the structure's stability and determinacy using matrix rank, solves for member axial forces and support reactions, and verifies every result against independent residual and NumPy checks.

This demo file provides a clean, symmetric, statically determinate 3-node triangular truss designed for live classroom or project-defense demonstrations. It can be imported directly into **Structure Designer** using the **Import** button.

---

## 2. Structure Geometry

The truss forms an isosceles triangle in the 2D $x$–$y$ plane (coordinates in metres):

```text
          C (2, 3)
          / \
         /   \
   A–C  /     \  B–C
       /       \
      /    ↓    \
     /   10 kN   \
    A ----------- B
  (0, 0)  A–B   (4, 0)
  Pin (▲)      Roller (◯)
```

- **Span ($A$–$B$):** $4.0\text{ m}$
- **Height (apex $C$):** $3.0\text{ m}$
- **Sloped member lengths ($A$–$C$ and $B$–$C$):** $\sqrt{2^2 + 3^2} = \sqrt{13} \approx 3.6056\text{ m}$

---

## 3. Nodes and Members

### Nodes
| ID | Label | $x$ (m) | $y$ (m) | Role |
|---:|:---:|---:|---:|---|
| 1 | `A` | `0.0` | `0.0` | Left base joint (Pin support) |
| 2 | `B` | `4.0` | `0.0` | Right base joint (Roller support) |
| 3 | `C` | `2.0` | `3.0` | Top apex joint (Loaded joint) |

### Members
| ID | Connection | Nodes | Length (m) | Angle (deg) | $EA$ (kN) |
|---:|:---:|:---:|---:|---:|---:|
| 1 | `A–B` | `[1, 2]` | `4.0000` | `0.00°` | `20000.0` |
| 2 | `A–C` | `[1, 3]` | `3.6056` | `56.31°` | `20000.0` |
| 3 | `B–C` | `[2, 3]` | `3.6056` | `123.69°` | `20000.0` |

---

## 4. Supports and Loading

### Supports
| ID | Node | Type | Axis | Reactions |
|---:|:---:|:---:|:---:|---|
| 1 | `1` (`A`) | `pin` | — | $R_{1x}$ (horizontal), $R_{1y}$ (vertical) |
| 2 | `2` (`B`) | `roller` | `y` | $R_{2y}$ (vertical) |

### External Loads
| ID | Node | Magnitude (kN) | Angle (deg CCW from $+x$) | Label | Vector $(F_x, F_y)$ |
|---:|:---:|---:|---:|---|---|
| 1 | `3` (`C`) | `10.0` | `-90.0` | `10 kN ↓ at C` | $(0,\ -10)\text{ kN}$ |

---

## 5. Mathematical Concepts Demonstrated

1. **Method of Joints as $A X = b$:**
   - Each of the $n = 3$ joints contributes 2 equilibrium equations ($\Sigma F_x = 0$, $\Sigma F_y = 0$), giving $2n = 6$ equations.
   - The unknowns vector $X = [T_1, T_2, T_3, R_{1x}, R_{1y}, R_{2y}]^T$ has $m + r = 3 + 3 = 6$ unknowns.
2. **Maxwell Determinacy Criterion & Matrix Rank:**
   - Count condition: $m + r = 3 + 3 = 6 = 2n$ (degree of static indeterminacy $= 0$).
   - Rank condition: $\operatorname{rank}(A) = 6 = \operatorname{rank}([A \mid b])$ and $\operatorname{nullity}(A) = 0$, proving the truss is both **statically determinate** and **kinematically stable** (no mechanisms or self-stress states).
3. **LU Decomposition & Independent Verification:**
   - Solved via Doolittle LU decomposition with partial pivoting ($PA = LU$).
   - Cross-checked against `numpy.linalg.solve`, joint-equilibrium residuals $\|A X - b\|_\infty$, and global equilibrium ($\Sigma F_x = 0$, $\Sigma F_y = 0$, $\Sigma M_O = 0$).
4. **Tension vs. Compression Sign Convention:**
   - Positive axial force ($T > 0$) $\rightarrow$ **Tension** (pulling on the joint).
   - Negative axial force ($T < 0$) $\rightarrow$ **Compression** (pushing into the joint).

---

## 6. Expected Analysis Behavior

Running `/api/analyze` on `sample_data/presentation_demo_truss.json` produces:

- **Classification:** `determinate` (`stable: true`, `consistent: true`)
- **Matrix Dimensions & Rank:** $6 \times 6$ system, $\operatorname{rank}(A) = 6$, $\operatorname{rank}([A \mid b]) = 6$, nullity $= 0$
- **Support Reactions:**
  - $R_{1x} = 0.000\text{ kN}$ (no horizontal external load)
  - $R_{1y} = +5.000\text{ kN}$ ($\uparrow$ upward at `A`)
  - $R_{2y} = +5.000\text{ kN}$ ($\uparrow$ upward at `B`)
- **Member Axial Forces:**
  - Member `1` (`A–B`): $+3.333\text{ kN}$ — **Tension** ($10 / 3\text{ kN}$)
  - Member `2` (`A–C`): $-6.009\text{ kN}$ — **Compression** ($-5\sqrt{13}/3\text{ kN}$)
  - Member `3` (`B–C`): $-6.009\text{ kN}$ — **Compression** ($-5\sqrt{13}/3\text{ kN}$)
- **Verification Status:** `verified` (all 7 checks pass)
  - Residual $\|Ax - b\|_\infty \approx 4.814 \times 10^{-11}$ (tolerance $10^{-8}$)
  - Agreement with `numpy.linalg.solve`: max difference $\approx 3.333 \times 10^{-11}$
  - Global equilibrium: $\Sigma F_x = 0$, $\Sigma F_y = 0$, $\Sigma M(\text{origin}) = 0$

---

## 7. Step-by-Step Presentation Walkthrough

1. **Verify Backend Connection:** Open **Dashboard** and confirm the backend status indicator is connected (`GET /api/health`).
2. **Open Structure Designer:** Navigate to **Structure Designer** (`/designer`).
3. **Import the Demo File:** Click **Import** and select `sample_data/presentation_demo_truss.json`.
   - Confirm nodes `A (0, 0)`, `B (4, 0)`, `C (2, 3)`, members `A–B`, `A–C`, `B–C`, the pin at `A`, the roller at `B`, and the `10 kN ↓` load at `C` render on the canvas.
4. **Inspect Equilibrium & Classification:** Show the automatic analysis verdict (**Determinate**, $\operatorname{rank}(A) = 6 = 2n$) and the assembled $6 \times 6$ equilibrium matrix $A$ and vector $b$.
5. **Explain Forces & Reactions:** Point out that the two sloped members (`A–C`, `B–C`) are in **compression** ($-6.009\text{ kN}$) while the bottom tie (`A–B`) is in **tension** ($+3.333\text{ kN}$), and the vertical load splits evenly into $R_{1y} = R_{2y} = 5\text{ kN}$.
6. **Show Numerical Verification:** Open **Results & Reports** (`/results`) or the verification badge to highlight the green **Verified** status, residual ($\sim 4.8 \times 10^{-11}$), and NumPy cross-check.
7. **Demonstrate Export / Round-Trip:** Click **Export** in Structure Designer to save the JSON and re-import it to show lossless round-trip persistence.
