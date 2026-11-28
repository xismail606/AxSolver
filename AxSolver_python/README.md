<!-- ===================== HEADER ===================== -->
<div align="center">
  <img 
    src="https://capsule-render.vercel.app/api?type=waving&color=gradient&text=AxSolver&height=140&section=header"
    alt="AxSolver Header"
    width="100%"
  />
</div>

# AxSolver — Desktop Version (Python)

Iterative methods solver for linear systems `A·x = b` — the desktop
deliverable of the Math 5 (Numerical Analysis) project. The same solver also
exists as a web app in the repository root (Astro + React).

## Screenshots

<p align="center">
  <img src="../docs/desktop-solve.png" alt="Desktop version — light theme" width="760" /><br/>
  <sub><b>Light theme</b> — the 4×4 example solved with Gauss-Jacobi (13 iterations at ε = 1e-4)</sub>
</p>

<p align="center">
  <img src="../docs/desktop-dark.png" alt="Desktop version — dark theme" width="760" /><br/>
  <sub><b>Dark theme ("Tokyo Night")</b> — one click restyles every widget, the charts and the title bar</sub>
</p>

## What it does

Solves `A·x = b` with three classical fixed-point iterations:

- **Gauss-Jacobi** — uses only the previous iterate's values within a sweep.
- **Gauss-Seidel** — uses freshly updated values as soon as they are computed.
- **SOR** (Successive Over-Relaxation) — Gauss-Seidel plus a relaxation
  factor `ω` (0 < ω < 2).

All three share the same stopping criterion, based on the infinity norm of
the difference between two consecutive iterates:

```
‖x^(k+1) − x^(k)‖∞ = max_i |x_i^(k+1) − x_i^(k)| < tolerance
```

## Features

- Dynamic `n × n` input grid (n = 2 … 6) for the matrix `A`, the vector `b`
  and the initial guess `x⁽⁰⁾`.
- Step-by-step iteration table (`ttk.Treeview` with both scrollbars): every
  iterate `x^(k)` and its error.
- Embedded matplotlib convergence chart — error vs. iteration on a log scale.
- **Compare All Methods** mode: three curves on one chart with a legend and a
  summary comparing the total number of iterations.
- Automatic diagonal-dominance check: if possible, rows are swapped to make
  `A` diagonally dominant (the user is notified); otherwise a divergence
  warning is shown.
- Friendly validation of every user input via `tkinter.messagebox`.
- Modern flat-design interface built on ttkbootstrap with a light/dark toggle
  ("Tokyo Night" palettes) that restyles every widget, the charts and even
  the Windows title bar — live.

## Requirements

- Python 3.8+ (tkinter is bundled with the standard Windows installer)
- numpy
- matplotlib
- ttkbootstrap (modern UI theme engine built on tkinter)

Install once:

```bash
pip install numpy matplotlib ttkbootstrap
```

## Run

```bash
python iterative_methods_solver.py
```

No build step — the single `.py` file is the whole application.

## Usage notes

- Enter one number per cell; integers, decimals and scientific notation
  (`3`, `-1.5`, `2e1`) are accepted.
- Tolerance must be strictly positive, max iterations a positive integer and
  the SOR factor must satisfy `0 < ω < 2`.
- If the matrix is not diagonally dominant but a row swap can fix it, the app
  swaps the rows automatically and reports the new order before solving.

## License

Released under the [MIT License](../LICENSE).

  <!-- ===================== FOOTER ===================== -->
  <div align="center">
    <img 
      src="https://capsule-render.vercel.app/api?type=waving&color=gradient&height=100&section=footer"
      width="100%"
    />
  </div>
