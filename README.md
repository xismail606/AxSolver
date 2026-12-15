<!-- ===================== HEADER ===================== -->
<div align="center">
  <img 
    src="https://capsule-render.vercel.app/api?type=waving&color=gradient&text=AxSolver&height=140&section=header"
    alt="AxSolver Header"
    width="100%"
  />
</div>

# AxSolver — Iterative Methods Solver for A·x = b

Math 5 (Numerical Analysis) project. Solves a system of linear equations
`A·x = b` step by step with the three classical fixed-point iterations:

| Method           | Behaviour                                                |
| ---------------- | -------------------------------------------------------- |
| **Gauss-Jacobi** | uses only the previous iterate's values within a sweep   |
| **Gauss-Seidel** | uses freshly updated values as soon as they are computed |
| **SOR**          | Gauss-Seidel plus a relaxation factor `ω` (0 < ω < 2)    |

All methods share one stopping criterion — the infinity norm of the difference
between consecutive iterates:

```
‖x^(k+1) − x^(k)‖∞ < tolerance ε
```

The repository ships **two independent implementations** of the same solver:

| Version     | Location                               | Stack                                                   |
| ----------- | -------------------------------------- | ------------------------------------------------------- |
| Web app     | this root (`src/`)                     | Astro + React + Tailwind — runs entirely in the browser |
| Desktop app | [`AxSolver_python/`](AxSolver_python/) | Python 3 + tkinter / ttkbootstrap + matplotlib          |

Shared numerical behaviour in both versions:

- **Compare All Methods** mode — the three methods run side by side, the
  iteration counts are shown together and the fastest one is highlighted.
- Automatic **diagonal-dominance handling** — rows are swapped (and the swap
  is mirrored back into the input grid) when that guarantees or improves
  convergence; otherwise a divergence warning is shown.
- **Step-by-step iteration table** (every iterate `x^(k)` and its error) and a
  **log-scale convergence chart** (error vs. iteration).

## Screenshots

<p align="center">
  <img src="docs/web-solve.png" alt="Web version — solving the 4×4 example with Gauss-Jacobi" width="820" /><br/>
  <sub><b>Web version</b> — system input, update rule and the Gauss-Jacobi convergence history (13 iterations at ε = 1e-4)</sub>
</p>

<p align="center">
  <img src="docs/web-compare.png" alt="Web version — Compare All Methods" width="820" /><br/>
  <sub><b>Compare All Methods</b> — Jacobi 13 · Gauss-Seidel 6 · SOR (ω = 1.25) 9 iterations, with the fastest one highlighted</sub>
</p>

<p align="center">
  <img src="docs/web-saved.png" alt="Web version — saved solutions kept in the browser" width="820" /><br/>
  <sub><b>Saved solutions</b> — every solve can be kept in this browser; opening an entry restores the inputs and the full solution</sub>
</p>

<p align="center">
  <img src="docs/web-pdf.png" alt="PDF report produced by the browser's print dialog" width="720" /><br/>
  <sub><b>PDF report</b> — system, parameters, <code>x*</code> per method with residuals, the convergence chart and the iteration log</sub>
</p>

<p align="center">
  <img src="docs/desktop-solve.png" alt="Desktop version — light theme" width="760" /><br/>
  <sub><b>Desktop version (Python)</b> — light theme, with the formula panel, iteration table and convergence plot</sub>
</p>

<p align="center">
  <img src="docs/desktop-dark.png" alt="Desktop version — dark theme" width="760" /><br/>
  <sub><b>Desktop version (Python)</b> — the same solve in the dark "Tokyo Night" theme</sub>
</p>

## Web version

### Features

- System size `n` chosen freely by the user — any size from 2 to 10 —
  with − / + steppers; resizing keeps the overlapping entries.
- Matrix `A`, right-hand side `b` and initial guess `x⁽⁰⁾` entered in one
  aligned grid; cells accept `3`, `-1.5`, `2e1`, …
- Live re-solve: once a solve has run, changing the size, method or any
  parameter re-runs it immediately.
- Invalid cells are highlighted inline with a per-cell error list.
- Parameters: tolerance `ε` (default `0.0001`), max iterations (default
  `100`), relaxation `ω` (default `1.25`, SOR only).
- Zero-pivot protection: a system with no possible non-zero diagonal is
  rejected before dividing by zero.
- **Saved solutions** — keep any solved system in this browser and reopen it
  later with its inputs and full solution — no account, no upload (details
  below).
- **PDF export** — a print-ready report of the solve, chart included; the
  browser's print dialog saves it as PDF (details below).

### Saved solutions & PDF

The **Save** button keeps the current problem next to **Solve**; the printer
icon on any saved entry (or the **PDF** button) produces the report.

- Stored in `localStorage` under `axsolver.saved.v1`, limited to 30 entries.
  Only the inputs are stored — `A`, `b`, `x⁽⁰⁾`, the method and the parameters
  `ε`, max iterations, `ω` — plus a one-line summary (iterations / converged
  per method). The iteration history is not stored: the entry is solved again
  on open, so the table, chart and residuals are always the real computation
  for the code that is running.
- Saving the same inputs twice updates that entry instead of adding a new one
  (the signature is the input grid + method + parameters).
- Entries are per browser profile and per origin. They survive reloads, tab
  closes and browser restarts, and disappear only when the browser's own
  *clear site data* removes them. Nothing is uploaded; there is no account and
  no server-side copy.
- Corrupt, foreign or outdated entries are dropped on read instead of
  breaking the list, and a `storage` event keeps several open tabs in sync.
- **PDF** opens the browser's print dialog on a print-only stylesheet
  (`.print-sheet`) — choose *Save as PDF* there. The report contains the system
  table, the parameters, `x*` and `‖A·x* − b‖∞` per method, the log-scale
  convergence chart (one curve per method, dashed `ε` line) and the iteration
  log, trimmed to the first 80 + last 40 rows with an "omitted" note when the
  history is longer.

### Run it

```bash
npm install
npm run dev        # dev server → http://localhost:4321
```

Production build:

```bash
npm run build      # static output in dist/
npm run preview    # serve the build locally
```

### Diagonal dominance

Before solving, the app checks whether `A` is strictly / weakly diagonally
dominant:

- **Strictly dominant** → solves directly (convergence guaranteed).
- Not dominant → it searches for a row permutation that is (up to `n = 8`
  exhaustively, larger sizes via a greedy assignment heuristic), swaps the
  rows and tells you the new order.
- No dominant arrangement but a non-zero diagonal exists → solves anyway with
  a divergence warning.

## Python version

See [`AxSolver_python/README.md`](AxSolver_python/README.md) — the desktop
deliverable of the same project.

## Project structure

```
src/
  pages/index.astro            landing page (hero, footer, sections)
  components/react/
    SolverApp.jsx              input grid, size/method/parameters, orchestration
    ConvergenceChart.jsx       log-scale error chart
    IterationTable.jsx         step-by-step iteration table
    FormulaPanel.jsx           method formulas (KaTeX)
    PrintSheet.jsx             print-only PDF report
    PrintChart.jsx             print-only convergence chart
    Navbar.jsx
  lib/solver.js                numerical engine (JS port of the desktop solver)
  lib/chartGeometry.js         shared log-scale axes for both charts
  lib/savedSolutions.js        saved-solution library (browser localStorage)
AxSolver_python/               desktop version (Python)
docs/                          screenshots used by the READMEs
```

## License

Released under the [MIT License](LICENSE).

  <!-- ===================== FOOTER ===================== -->
  <div align="center">
    <img 
      src="https://capsule-render.vercel.app/api?type=waving&color=gradient&height=100&section=footer"
      width="100%"
    />
  </div>
