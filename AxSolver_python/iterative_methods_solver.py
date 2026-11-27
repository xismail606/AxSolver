#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
 ITERATIVE METHODS SOLVER FOR LINEAR SYSTEMS  (A.x = b)
 Math 5 -- Numerical Analysis desktop project
================================================================================

This application solves a system of linear equations  A.x = b  using three
classical fixed-point (iterative) methods:

    * Gauss-Jacobi
    * Gauss-Seidel
    * Successive Over-Relaxation (SOR, with relaxation factor omega)

All three methods share the SAME stopping criterion, based on the infinity
norm of the difference between two consecutive iterates:

    || x^(k+1) - x^(k) ||_inf  =  max_i | x_i^(k+1) - x_i^(k) |  <  tolerance

Features
--------
* Dynamic n x n input grid (n = 2 ... 6) for the matrix A, the vector b and
  the initial guess x^(0).
* Step-by-step iteration table (ttk.Treeview with both scrollbars).
* Embedded matplotlib convergence chart (error vs. iteration, log scale).
* "Compare All Methods" mode: three curves on one chart, a legend, and a
  summary label comparing the total number of iterations.
* Automatic diagonal-dominance check: if possible, rows are swapped to make A
  diagonally dominant (the user is notified); otherwise a divergence warning
  is shown.
* Friendly validation of every user input via tkinter.messagebox.
* Modern flat-design interface built on ttkbootstrap, with a light/dark
  toggle ("Tokyo Night" palettes) that restyles every widget, the charts and
  even the Windows title bar — live.

Dependencies
------------
    Python 3.8+   (tkinter is bundled with the standard Windows installer)
    numpy
    matplotlib
    ttkbootstrap  (modern UI theme engine, built on tkinter)

Install them once with:
    pip install numpy matplotlib ttkbootstrap

Run:
    python iterative_methods_solver.py
"""

# =============================================================================
#  IMPORTS
# =============================================================================
import itertools
import math

try:
    import numpy as np
except ImportError:
    raise SystemExit("numpy is required. Install it with:  pip install numpy")

import tkinter as tk
from tkinter import ttk, messagebox

try:
    import matplotlib
    matplotlib.use("TkAgg")  # must be selected BEFORE importing Tk widgets
    from matplotlib.figure import Figure
    from matplotlib.backends.backend_tkagg import (
        FigureCanvasTkAgg, NavigationToolbar2Tk)
    from matplotlib.ticker import MaxNLocator
except ImportError:
    raise SystemExit("matplotlib is required. Install it with:  pip install matplotlib")

try:
    import ttkbootstrap as ttkb            # modern theme engine over tkinter
except ImportError:
    raise SystemExit("ttkbootstrap is required for the modern UI theme.\n"
                     "Install it with:  pip install ttkbootstrap")


# =============================================================================
#  CONSTANTS
# =============================================================================
APP_TITLE = "Iterative Methods Solver  —  A·x = b   (Gauss-Jacobi · Gauss-Seidel · SOR)"

METHOD_JACOBI = "Gauss-Jacobi"
METHOD_SEIDEL = "Gauss-Seidel"
METHOD_SOR = "SOR"
METHOD_COMPARE = "Compare All Methods"

ALL_METHODS = [METHOD_JACOBI, METHOD_SEIDEL, METHOD_SOR]
METHOD_OPTIONS = ALL_METHODS + [METHOD_COMPARE]

# --- UI themes ----------------------------------------------------------------
# ttkbootstrap v2 theme pair used by the Dark-mode toggle. Both palettes belong
# to the same design family ("Tokyo Night" day / night), so switching feels
# natural and every curve / panel colour is derived from the active theme.
THEME_LIGHT = "tokyo-night-light"
THEME_DARK = "tokyo-night-dark"

# Unicode subscripts used for x1 ... x6 in table headers / status messages.
SUBSCRIPTS = "₁₂₃₄₅₆"


def _blend(c1, c2, t):
    """Mix hex colours c1 -> c2 by fraction t (0 = c1, 1 = c2)."""
    try:
        a = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
        b = [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    except (ValueError, IndexError):
        return c1                                   # non-hex colour — keep it
    mixed = (round((1 - t) * x + t * y) for x, y in zip(a, b))
    return "#" + "".join(f"{v:02x}" for v in mixed)


def _luma(c):
    """Perceived brightness of a hex colour (0 = black, 1 = white)."""
    try:
        r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    except (ValueError, IndexError):
        return 0.5
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255


def _set_dark_titlebar(root, dark=True):
    """Ask Windows to draw a dark title bar for this window (Win 10/11).
    Best effort — silently ignored on other operating systems."""
    try:
        import ctypes
        hwnd = int(root.frame(), 16)                # top-level window handle
        for attribute in (20, 19):                  # 20: newer builds, 19: older
            value = ctypes.c_int(1 if dark else 0)
            if ctypes.windll.dwmapi.DwmSetWindowAttribute(
                    hwnd, attribute, ctypes.byref(value), 4) == 0:
                break
    except Exception:
        pass

# --- Update formulas (LaTeX-flavoured, rendered by matplotlib's mathtext) ---
FORMULA_JACOBI = (
    r"$x_i^{(k+1)} \;=\; \dfrac{1}{a_{ii}}\;\left(\, b_i \;-\; "
    r"\sum_{j \neq i} a_{ij}\, x_j^{(k)} \right)$"
)
FORMULA_SEIDEL = (
    r"$x_i^{(k+1)} \;=\; \dfrac{1}{a_{ii}}\;\left(\, b_i \;-\; "
    r"\sum_{j<i} a_{ij}\, x_j^{(k+1)} \;-\; \sum_{j>i} a_{ij}\, x_j^{(k)} \right)$"
)
FORMULA_SOR = (
    r"$x_i^{(k+1)} \;=\; (1-\omega)\, x_i^{(k)} \;+\; \dfrac{\omega}{a_{ii}}\;"
    r"\left(\, b_i \;-\; \sum_{j<i} a_{ij}\, x_j^{(k+1)} \;-\; "
    r"\sum_{j>i} a_{ij}\, x_j^{(k)} \right)$"
)
# Stopping criterion shown under every formula.
FORMULA_CRITERION = (
    r"$\mathrm{stop\;when:}\;\; \|x^{(k+1)}-x^{(k)}\|_\infty"
    r" \;=\; \max_i\, |\,x_i^{(k+1)}-x_i^{(k)}\,| \;<\; \varepsilon$"
)

FORMULAS = {
    METHOD_JACOBI: FORMULA_JACOBI,
    METHOD_SEIDEL: FORMULA_SEIDEL,
    METHOD_SOR:    FORMULA_SOR,
}

# Welcome text of the status box.
READY_LINES = [
    ("h",     "Ready."),
    ("plain", "Fill in A, b and the initial guess x⁽⁰⁾ (or press Load Example), "
              "choose a method, then press Solve."),
    ("plain", "Tip: the default template matrix is diagonally dominant, so the "
              "iterations always converge."),
]


# =============================================================================
#  NUMERICAL CORE
# =============================================================================
class InputError(ValueError):
    """Raised when the user's input cannot be parsed / is invalid."""


def solve_iterative(A, b, x0, method, tol, max_iter, omega=1.0):
    """
    Solve A·x = b with the selected iterative method.

    Parameters
    ----------
    A        : (n, n) ndarray — system matrix (diagonal must be non-zero)
    b        : (n,)  ndarray — right-hand side
    x0       : (n,)  ndarray — initial guess x^(0)
    method   : str            — one of ALL_METHODS
    tol      : float          — stopping tolerance ε (infinity-norm error)
    max_iter : int            — maximum number of sweeps (≥ 1)
    omega    : float          — relaxation factor (used by SOR only)

    Returns a dict:
        history    : list of (k, x^(k) as ndarray, error) — error is None for k = 0
        errors     : list of errors for k = 1, 2, ...
        final_x    : last iterate
        iterations : number of sweeps actually performed
        converged  : True if the tolerance was reached
        diverged   : True if the iterates became non-finite / unbounded
        message    : human-readable summary
    """
    n = b.shape[0]
    x_old = np.array(x0, dtype=float)
    x_new = x_old.copy()
    history = [(0, x_old.copy(), None)]      # iteration 0 = the initial guess
    errors = []
    converged = diverged = False
    k_used = 0

    for k in range(1, max_iter + 1):
        x_new = x_old.copy()                 # Seidel/SOR update row by row
        for i in range(n):
            sigma = 0.0
            for j in range(n):
                if method == METHOD_JACOBI:
                    # Jacobi uses ONLY the previous iterate.
                    if j != i:
                        sigma += A[i, j] * x_old[j]
                else:
                    # Gauss-Seidel and SOR split the sum:
                    #   j < i -> values already updated in this sweep (x^(k+1))
                    #   j > i -> values still from the previous sweep  (x^(k))
                    if j < i:
                        sigma += A[i, j] * x_new[j]
                    elif j > i:
                        sigma += A[i, j] * x_old[j]

            if method == METHOD_SOR:
                # SOR = relaxation of the Gauss-Seidel step.
                x_new[i] = (1.0 - omega) * x_old[i] + (omega / A[i, i]) * (b[i] - sigma)
            else:
                x_new[i] = (b[i] - sigma) / A[i, i]

        # ---- stopping criterion:  || x_new - x_old ||_inf < tol -------------
        err = float(np.max(np.abs(x_new - x_old)))
        history.append((k, x_new.copy(), err))
        errors.append(err)
        k_used = k

        if (not np.all(np.isfinite(x_new))) or err > 1e12:
            diverged = True                  # values exploded
            break
        if err < tol:
            converged = True                 # tolerance reached
            break
        x_old = x_new

    if converged:
        message = f"Converged in {k_used} iterations (ε = {tol:g})."
    elif diverged:
        message = ("Diverged — the iterates became unbounded. The method does "
                   "not converge for this matrix (check ω).")
    else:
        message = (f"Stopped: {max_iter} iterations reached without meeting "
                   f"ε = {tol:g}.")
    return {
        "history": history, "errors": errors, "final_x": x_new,
        "iterations": k_used, "converged": converged,
        "diverged": diverged, "message": message,
    }


def dominance_flags(A):
    """Return (strict, weak): whether A is strictly / weakly diagonally dominant."""
    n = A.shape[0]

    def off_sum(i):
        return sum(abs(A[i, j]) for j in range(n) if j != i)

    strict = all(abs(A[i, i]) > off_sum(i) for i in range(n))
    weak = all(abs(A[i, i]) >= off_sum(i) for i in range(n))
    return strict, weak


def find_dominant_permutation(A):
    """
    Search all row permutations of A (n ≤ 6, so at most 720 — cheap) for one
    that is diagonally dominant and has no zero on the diagonal.

    Returns (perm, kind):
        perm  : tuple p such that the new row i equals the old row p[i]
        kind  : "strict"  -> strictly diagonally dominant
                "weak"    -> weakly diagonally dominant
                "nonzero" -> at least no zero on the diagonal
                (None, None) -> even that is impossible
    """
    n = A.shape[0]
    best = (-1, None, None)                  # (score, perm, kind)
    for perm in itertools.permutations(range(n)):
        # A permutation is only usable if it removes every zero from the diagonal.
        if any(A[perm[i], i] == 0 for i in range(n)):
            continue
        if best[0] < 0:                      # first usable permutation found
            best = (0, perm, "nonzero")
        if all(abs(A[perm[i], i]) > sum(abs(A[perm[i], j]) for j in range(n) if j != i)
               for i in range(n)):
            return perm, "strict"            # cannot do better — stop immediately
        if best[0] < 1 and all(abs(A[perm[i], i]) >= sum(abs(A[perm[i], j])
                                 for j in range(n) if j != i) for i in range(n)):
            best = (1, perm, "weak")
    return best[1], best[2]


# =============================================================================
#  GUI APPLICATION
# =============================================================================
class IterativeSolverApp:
    """Main application: builds the whole tkinter UI and runs the solves."""

    def __init__(self, root):
        self.root = root

        # ---- UI state variables ------------------------------------------------
        self.size_var = tk.StringVar(value="3")       # system size n (2..6)
        self.current_n = 3
        self.a_vars = None                            # StringVar grid for A
        self.b_vars = None                            # StringVar list for b
        self.x0_vars = None                           # StringVar list for x^(0)
        self.method_var = tk.StringVar(value=METHOD_JACOBI)
        self.tol_var = tk.StringVar(value="0.0001")
        self.maxit_var = tk.StringVar(value="100")
        self.omega_var = tk.StringVar(value="1.25")
        self.table_method_var = tk.StringVar(value=METHOD_JACOBI)
        self.summary_var = tk.StringVar(value="")
        self.last_results = None                      # {method: result dict}
        self.dark_var = tk.BooleanVar(value=False)    # Dark-mode toggle
        self._last_status_lines = READY_LINES         # for re-render on toggle
        self._last_plot = None                        # for re-render on toggle

        self._build_header()            # title bar + theme switch + body frame
        self._build_left_panel()
        self._build_right_panel()

        # ---- initial UI state --------------------------------------------------
        self._rebuild_input_grid()      # fill the n = 3 template
        self._configure_tree(self.current_n)
        self._sync_look()               # paint everything + first renders
        self._update_omega_state()

    # ------------------------------------------------------------------ style
    def _theme(self):
        """Derive the palette used by the custom surfaces (status box, charts,
        table stripes) from the ACTIVE ttkbootstrap theme, so everything stays
        in perfect harmony with the widget colours."""
        c = self.root.style.colors
        bg, fg = c.bg, c.fg
        is_dark = _luma(fg) > _luma(bg)             # light text -> dark theme
        return {
            "bg": bg, "fg": fg,
            "dark":      is_dark,
            "muted":     _blend(fg, bg, 0.45),   # secondary / hint text
            "card":      _blend(bg, fg, 0.06),   # raised panels, charts
            "status_bg": _blend(bg, fg, 0.04),   # status box + formula surface
            "stripe":    _blend(bg, fg, 0.06),   # striped table rows
            "line":      _blend(fg, bg, 0.45),   # chart reference lines
            "grid":      _blend(fg, bg, 0.80),   # chart grid
            # The matplotlib toolbar ships DARK glyph icons: on a dark theme
            # they need a light strip to stay visible (and vice versa).
            "toolbar":   _blend(bg, fg, 0.82) if is_dark else _blend(bg, fg, 0.15),
            "accent":    c.primary,
            "ok": c.success, "warn": c.warning, "err": c.danger,
        }

    def _method_colors(self):
        """Curve colours taken straight from the theme palette, so they adapt
        automatically to light and dark backgrounds."""
        c = self.root.style.colors
        return {METHOD_JACOBI: c.danger,         # red family
                METHOD_SEIDEL: c.info,           # blue family
                METHOD_SOR:    c.success}        # green family

    def _sync_look(self):
        """(Re)apply fonts and the custom-surface colours after a theme switch
        (switching resets every ttk style), then re-render the dynamic panels
        (formula, status box, chart) so no stale colours remain."""
        t = self._theme()
        st = self.root.style
        c = st.colors

        # ---- fonts & small style touches ------------------------------------
        st.configure("Title.TLabel", font=("Segoe UI", 16, "bold"))
        st.configure("Sub.TLabel", font=("Segoe UI", 9), foreground=t["muted"])
        st.configure("Small.TLabel", font=("Segoe UI", 8), foreground=t["muted"])
        st.configure("TLabelframe.Label", font=("Segoe UI", 10, "bold"))
        st.configure("TButton", padding=(12, 5))
        st.configure("success.TButton", font=("Segoe UI", 10, "bold"))
        st.configure("Treeview", font=("Consolas", 9), rowheight=22)
        st.configure("Treeview.Heading", font=("Segoe UI", 9, "bold"))

        # ---- input surfaces: lift them off the near-black theme default, add
        #      a visible border, and stop readonly comboboxes from looking
        #      like permanently selected text (blue highlight) ---------------
        raised = _blend(c.inputbg, c.fg, 0.07)
        border = _blend(c.fg, c.bg, 0.30)
        for name in ("TEntry", "TSpinbox"):
            st.configure(name, fieldbackground=raised, foreground=c.inputfg,
                         background=raised, bordercolor=border,
                         lightcolor=raised, darkcolor=raised,
                         insertcolorbackground=c.inputfg)
        st.configure("TCombobox", fieldbackground=raised, background=raised,
                     foreground=c.inputfg, arrowcolor=c.fg, bordercolor=border,
                     selectbackground=raised, selectforeground=c.inputfg)
        st.map("TCombobox",
               fieldbackground=[("readonly", raised), ("disabled", t["bg"])],
               foreground=[("readonly", c.inputfg), ("disabled", t["muted"])],
               selectbackground=[("readonly", raised)],
               selectforeground=[("readonly", c.inputfg)])
        # iteration table: same raised surface so it does not look pitch black
        st.configure("Treeview", background=raised, fieldbackground=raised,
                     foreground=t["fg"])

        # ---- plain tk widgets -------------------------------------------------
        self.status_text.configure(background=t["status_bg"],
                                   foreground=t["fg"],
                                   insertbackground=t["fg"])
        for tag, color in (("h", t["accent"]), ("ok", t["ok"]),
                           ("warn", t["warn"]), ("err", t["err"]),
                           ("plain", t["fg"])):
            self.status_text.tag_configure(tag, foreground=color)
        self.tree.tag_configure("even", background=t["stripe"])
        self.summary_label.configure(foreground=t["accent"])
        self.canvas.get_tk_widget().configure(background=t["card"])
        # The formula canvas shares the status box surface, so the whole
        # "Formula & Status" panel reads as ONE seamless card.
        self.formula_canvas.get_tk_widget().configure(background=t["status_bg"])
        # Toolbar strip: a surface that keeps matplotlib's glyph icons visible
        # (they are dark drawings — invisible on a dark background).
        for widget in (self.toolbar, *self.toolbar.winfo_children()):
            try:
                # dict form: configure() takes arbitrary widget options, but
                # static checkers only know keyword options of Misc.configure
                widget.configure({"background": t["toolbar"]})
            except tk.TclError:
                pass

        # ---- combobox drop-down list (a classic listbox underneath) -----------
        for opt, val in (("*TCombobox*Listbox.background", raised),
                         ("*TCombobox*Listbox.foreground", c.inputfg),
                         ("*TCombobox*Listbox.selectBackground", c.selectbg),
                         ("*TCombobox*Listbox.selectForeground", c.selectfg)):
            self.root.option_add(opt, val)

        # ---- matplotlib palette (applies to every newly drawn axes) -----------
        matplotlib.rcParams.update({
            "figure.facecolor": t["card"], "axes.facecolor": t["card"],
            "savefig.facecolor": t["card"],
            "text.color": t["fg"], "axes.labelcolor": t["fg"],
            "axes.edgecolor": t["line"],
            "xtick.color": t["muted"], "ytick.color": t["muted"],
            "grid.color": t["grid"],
            "legend.facecolor": t["card"], "legend.edgecolor": t["line"],
        })
        self.formula_fig.set_facecolor(t["status_bg"])
        self.fig.set_facecolor(t["card"])

        # ---- dark Windows title bar (best effort) ------------------------------
        _set_dark_titlebar(self.root, self.dark_var.get())

        # ---- re-render dynamic content with the new palette --------------------
        self._show_formula()
        self._set_status(self._last_status_lines)
        if self._last_plot is not None:
            self._plot_results(*self._last_plot)
        else:
            self._plot_placeholder()

    def _toggle_theme(self):
        """Called by the Dark-mode switch: swap the ttkbootstrap theme, then
        repaint every custom surface from the new palette."""
        try:
            self.root.style.theme_use(
                THEME_DARK if self.dark_var.get() else THEME_LIGHT)
        except tk.TclError:
            pass  # theme name unavailable — keep the current one
        self._sync_look()

    # =================================================================== HEADER
    def _build_header(self):
        """Top bar: application title, subtitle and the Dark-mode switch.
        Creates the body frame that hosts the two side panels."""
        header = ttk.Frame(self.root, padding=(16, 12, 16, 8))
        header.pack(side="top", fill="x")

        ttk.Label(header, text="Iterative Methods Solver",
                  style="Title.TLabel").pack(side="left")
        ttk.Label(header,
                  text="A·x = b    ·    Gauss-Jacobi    ·    Gauss-Seidel    ·    SOR",
                  style="Sub.TLabel").pack(side="left", padx=16, pady=(8, 0))

        # Plain themed checkbutton — predictable rendering in both themes.
        ttk.Checkbutton(header, text="Dark mode", variable=self.dark_var,
                        command=self._toggle_theme).pack(side="right",
                                                         pady=(6, 0))

        ttk.Separator(self.root, orient="horizontal").pack(fill="x")

        self.body = ttk.Frame(self.root)
        self.body.pack(side="top", fill="both", expand=True)

    # =============================================================== LEFT SIDE
    def _build_left_panel(self):
        left = ttk.Frame(self.body, padding=(12, 8, 6, 8))
        left.pack(side="left", fill="y")

        # ---- System size ----------------------------------------------------
        frm_size = ttk.LabelFrame(left, text=" System Size (n) ", padding=8)
        frm_size.pack(fill="x", pady=(0, 6))
        ttk.Label(frm_size, text="Matrix size n:").pack(side="left")
        self.size_spin = ttk.Spinbox(frm_size, from_=2, to=6, increment=1,
                                     width=5, textvariable=self.size_var,
                                     font=("Consolas", 11),
                                     command=self._on_size_changed)
        self.size_spin.pack(side="left", padx=8)
        ttk.Label(frm_size, text="(2 – 6)", style="Small.TLabel").pack(side="left")
        self.size_var.trace_add("write", self._on_size_changed)
        self.size_spin.bind("<FocusOut>",
                            lambda e: self.size_var.set(str(self.current_n)))

        # ---- System input ---------------------------------------------------
        frm_input = ttk.LabelFrame(left, text=" System Input:  A·x = b ",
                                   padding=8)
        frm_input.pack(fill="x", pady=(0, 6))
        self.grid_frame = ttk.Frame(frm_input)
        self.grid_frame.pack(fill="x")
        ttk.Label(frm_input,
                  text="Every cell must contain a number (e.g. 3, -1.5, 2e1).",
                  style="Small.TLabel").pack(anchor="w", pady=(6, 0))

        # ---- Method selection ----------------------------------------------
        frm_method = ttk.LabelFrame(left, text=" Method ", padding=8)
        frm_method.pack(fill="x", pady=(0, 6))
        ttk.Label(frm_method, text="Iterative method:").pack(side="left")
        self.method_combo = ttk.Combobox(
            frm_method, values=METHOD_OPTIONS, textvariable=self.method_var,
            state="readonly", width=22, font=("Segoe UI", 10))
        self.method_combo.pack(side="left", padx=8)
        self.method_combo.bind("<<ComboboxSelected>>",
                               lambda e: self._on_method_change())

        # ---- Parameters -----------------------------------------------------
        frm_params = ttk.LabelFrame(left, text=" Parameters ", padding=8)
        frm_params.pack(fill="x", pady=(0, 6))
        frm_params.columnconfigure(1, weight=1)

        ttk.Label(frm_params, text="Tolerance ε:").grid(row=0, column=0, sticky="w", pady=2)
        self.tol_entry = ttk.Entry(frm_params, width=12, justify="center",
                                   textvariable=self.tol_var, font=("Consolas", 10))
        self.tol_entry.grid(row=0, column=1, sticky="w", padx=(8, 0), pady=2)

        ttk.Label(frm_params, text="Max iterations:").grid(row=1, column=0, sticky="w", pady=2)
        self.maxit_entry = ttk.Entry(frm_params, width=12, justify="center",
                                     textvariable=self.maxit_var, font=("Consolas", 10))
        self.maxit_entry.grid(row=1, column=1, sticky="w", padx=(8, 0), pady=2)

        self.omega_label = ttk.Label(frm_params, text="Relaxation ω:")
        self.omega_label.grid(row=2, column=0, sticky="w", pady=2)
        self.omega_entry = ttk.Entry(frm_params, width=12, justify="center",
                                     textvariable=self.omega_var,
                                     font=("Consolas", 10))
        self.omega_entry.grid(row=2, column=1, sticky="w", padx=(8, 0), pady=2)
        ttk.Label(frm_params, text="(0 < ω < 2)", style="Small.TLabel")\
            .grid(row=2, column=2, sticky="w", padx=(6, 0))

        # ---- Actions --------------------------------------------------------
        frm_actions = ttk.LabelFrame(left, text=" Actions ", padding=8)
        frm_actions.pack(fill="x", pady=(0, 6))
        self.solve_btn = ttk.Button(frm_actions, text="Solve",
                                    style="success.TButton",
                                    command=self._on_solve)
        self.solve_btn.pack(side="left", padx=(0, 8))
        ttk.Button(frm_actions, text="Load Example",
                   style="info-outline.TButton",
                   command=self._on_load_example).pack(side="left", padx=(0, 8))
        ttk.Button(frm_actions, text="Clear",
                   style="secondary-outline.TButton",
                   command=self._on_clear).pack(side="left")

    # ============================================================== RIGHT SIDE
    def _build_right_panel(self):
        right = ttk.Frame(self.body, padding=(6, 8, 12, 8))
        right.pack(side="left", fill="both", expand=True)

        # ---- Formula & status ------------------------------------------------
        frm_status = ttk.LabelFrame(right, text=" Formula & System Status ",
                                    padding=6)
        frm_status.pack(fill="x", pady=(0, 6))

        # The update formula is rendered with matplotlib's mathtext engine,
        # which gives real textbook-quality mathematics inside the GUI.
        self.formula_fig = Figure(figsize=(5.8, 1.2), dpi=100,
                                  facecolor="white")
        self.formula_canvas = FigureCanvasTkAgg(self.formula_fig,
                                                master=frm_status)
        self.formula_canvas.get_tk_widget().pack(fill="x", pady=(0, 4))

        self.status_text = tk.Text(frm_status, height=6, wrap="word",
                                   relief="flat", background="#f7f9fb",
                                   font=("Segoe UI", 9), padx=8, pady=6,
                                   takefocus=0, state="disabled")
        self.status_text.pack(fill="x")
        for tag, cfg in {
            "h":     dict(foreground="#0b5394", font=("Segoe UI", 10, "bold")),
            "ok":    dict(foreground="#1a7f37"),
            "warn":  dict(foreground="#b45309"),
            "err":   dict(foreground="#b91c1c"),
            "plain": dict(foreground="#333333"),
        }.items():
            self.status_text.tag_configure(tag, **cfg)

        # ---- Iteration table -------------------------------------------------
        frm_table = ttk.LabelFrame(right, text=" Step-by-Step Iteration Table ",
                                   padding=6)
        frm_table.pack(fill="x", pady=(0, 6))

        rowf = ttk.Frame(frm_table)
        rowf.pack(fill="x", pady=(0, 4))
        ttk.Label(rowf, text="Show details for:").pack(side="left")
        self.table_combo = ttk.Combobox(rowf, values=ALL_METHODS, width=20,
                                        state="disabled",
                                        textvariable=self.table_method_var)
        self.table_combo.pack(side="left", padx=6)
        self.table_combo.bind("<<ComboboxSelected>>",
                              lambda e: self._populate_table())
        ttk.Label(rowf, text="error = ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞",
                  style="Small.TLabel").pack(side="right")

        tf = ttk.Frame(frm_table)
        tf.pack(fill="both", expand=True)
        self.tree = ttk.Treeview(tf, show="headings", height=8,
                                 selectmode="browse")
        ysb = ttk.Scrollbar(tf, orient="vertical", command=self.tree.yview)
        xsb = ttk.Scrollbar(tf, orient="horizontal", command=self.tree.xview)
        self.tree.configure(yscrollcommand=ysb.set, xscrollcommand=xsb.set)
        self.tree.grid(row=0, column=0, sticky="nsew")
        ysb.grid(row=0, column=1, sticky="ns")
        xsb.grid(row=1, column=0, sticky="ew")
        tf.rowconfigure(0, weight=1)
        tf.columnconfigure(0, weight=1)
        self.tree.tag_configure("even", background="#eef3f8")  # striped rows

        # ---- Convergence chart ----------------------------------------------
        frm_plot = ttk.LabelFrame(right, text=" Convergence Plot  (error vs. "
                                               "iteration, log scale) ",
                                  padding=6)
        frm_plot.pack(fill="both", expand=True)

        toolbar_f = ttk.Frame(frm_plot)
        toolbar_f.pack(fill="x")
        self.fig = Figure(figsize=(5.8, 2.9), dpi=100, facecolor="white")
        self.canvas = FigureCanvasTkAgg(self.fig, master=frm_plot)
        self.toolbar = NavigationToolbar2Tk(self.canvas, toolbar_f)
        self.toolbar.update()
        self.canvas.get_tk_widget().pack(fill="both", expand=True)

        self.summary_label = ttk.Label(frm_plot, textvariable=self.summary_var,
                                       font=("Segoe UI", 9, "bold"),
                                       foreground="#0b5394", wraplength=880,
                                       justify="left")
        self.summary_label.pack(fill="x", pady=(3, 0))

    # ===================================================== INPUT GRID (dynamic)
    @staticmethod
    def _default_template(n):
        """
        A small, ALWAYS diagonally-dominant tridiagonal template so that a
        fresh grid can be solved immediately:
            A = tridiag(1, 4, 1),  b chosen so the exact solution is x = (1,...,1)
        """
        A = [["4" if i == j else ("1" if abs(i - j) == 1 else "0")
              for j in range(n)] for i in range(n)]
        # Row sums with x = (1,...,1): edge rows sum to 5, interior rows to 6.
        b = ["5" if i in (0, n - 1) else "6" for i in range(n)]
        return A, b, ["0"] * n

    def _rebuild_input_grid(self, reset=False):
        """(Re)create the Entry grid for A, b and x^(0) at the current size.
        By default values the user already typed are preserved; with
        reset=True the fresh diagonally-dominant template is restored."""
        n = self.current_n

        # Remember previous values so resizing does not destroy user input.
        old_a, old_b, old_x0 = {}, {}, {}
        if self.a_vars is not None and not reset:
            for i, row in enumerate(self.a_vars):
                for j, var in enumerate(row):
                    old_a[(i, j)] = var.get()
            for i in range(len(self.b_vars)):
                old_b[i] = self.b_vars[i].get()
                old_x0[i] = self.x0_vars[i].get()

        for child in self.grid_frame.winfo_children():
            child.destroy()

        def_a, def_b, def_x0 = self._default_template(n)
        self.a_vars = [[tk.StringVar(value=old_a.get((i, j), def_a[i][j]))
                        for j in range(n)] for i in range(n)]
        self.b_vars = [tk.StringVar(value=old_b.get(i, def_b[i])) for i in range(n)]
        self.x0_vars = [tk.StringVar(value=old_x0.get(i, def_x0[i])) for i in range(n)]

        grid = self.grid_frame
        # Column headers: 1 ... n
        for j in range(n):
            ttk.Label(grid, text=str(j + 1), style="Small.TLabel") \
                .grid(row=0, column=1 + j)
        ttk.Label(grid, text="A", font=("Segoe UI", 10, "bold")) \
            .grid(row=1, column=0, rowspan=n, sticky="e", padx=(0, 6))
        # Matrix A entries
        for i in range(n):
            ttk.Label(grid, text=str(i + 1), style="Small.TLabel") \
                .grid(row=1 + i, column=0, sticky="e", padx=(0, 2))
            for j in range(n):
                e = ttk.Entry(grid, width=7, justify="center",
                              textvariable=self.a_vars[i][j],
                              font=("Consolas", 10))
                e.grid(row=1 + i, column=1 + j, padx=2, pady=2)
                e.bind("<Return>", self._solve_from_event)

        # Vector b (aligned under the matrix columns)
        row_b = 1 + n
        ttk.Label(grid, text="b", font=("Segoe UI", 10, "bold")) \
            .grid(row=row_b, column=0, sticky="e", padx=(0, 6))
        for j in range(n):
            e = ttk.Entry(grid, width=7, justify="center",
                          textvariable=self.b_vars[j], font=("Consolas", 10))
            e.grid(row=row_b, column=1 + j, padx=2, pady=2)
            e.bind("<Return>", self._solve_from_event)

        # Initial guess x^(0)
        row_x = 2 + n
        ttk.Label(grid, text="x⁽⁰⁾", font=("Segoe UI", 10, "bold")) \
            .grid(row=row_x, column=0, sticky="e", padx=(0, 6))
        for j in range(n):
            e = ttk.Entry(grid, width=7, justify="center",
                          textvariable=self.x0_vars[j], font=("Consolas", 10))
            e.grid(row=row_x, column=1 + j, padx=2, pady=2)
            e.bind("<Return>", self._solve_from_event)

    def _on_size_changed(self, *_):
        """Called when the spinbox value changes (typed or via arrows)."""
        try:
            n = int(float(self.size_var.get()))
        except (ValueError, tk.TclError):
            return                                  # mid-typing / garbage
        if 2 <= n <= 6 and n != self.current_n:
            self.current_n = n
            self._rebuild_input_grid()
            # Reset the outputs — the previous table belongs to the old system.
            self.last_results = None
            self.summary_var.set("")
            self._configure_tree(n)
            self._plot_placeholder()
            self._set_status(READY_LINES)

    # ============================================================== UI helpers
    def _solve_from_event(self, _event):
        """Pressing Enter inside any input cell triggers Solve."""
        self._on_solve()

    def _on_method_change(self):
        """Refresh the formula display and the ω entry state."""
        self._show_formula()
        self._update_omega_state()

    def _update_omega_state(self):
        """ω is only relevant for SOR and Compare All — grey it out otherwise."""
        needed = self.method_var.get() in (METHOD_SOR, METHOD_COMPARE)
        state = "normal" if needed else "disabled"
        self.omega_entry.configure(state=state)
        self.omega_label.configure(state=state)

    def _show_formula(self):
        """Render the update formula(s) of the selected method as real math."""
        method = self.method_var.get()
        compare = method == METHOD_COMPARE
        t = self._theme()

        # Draw at the REAL canvas width. matplotlib's Tk backend never shrinks
        # its internal photo image on a redraw, so if the figure is rendered
        # smaller than the canvas, a 'ghost' band of stale pixels from the
        # previous theme/render stays visible on the right. Matching the size
        # pixel-for-pixel and trimming the photo afterwards prevents it.
        widget = self.formula_canvas.get_tk_widget()
        wpx = widget.winfo_width()
        if wpx < 100:                        # not laid out yet — sensible default
            wpx = 580
        height_in = 2.15 if compare else 1.2
        self.formula_fig.set_size_inches(wpx / self.formula_fig.dpi, height_in)
        self.formula_fig.set_facecolor(t["status_bg"])
        self.formula_fig.clf()
        ax = self.formula_fig.add_subplot(111)
        ax.axis("off")
        if compare:
            for y, name in zip((0.86, 0.55, 0.24), ALL_METHODS):
                ax.text(0.5, y, FORMULAS[name], ha="center", va="center",
                        fontsize=10.5, transform=ax.transAxes)
            ax.text(0.5, 0.02, FORMULA_CRITERION, ha="center", va="center",
                    fontsize=8, color=t["muted"], transform=ax.transAxes)
        else:
            ax.text(0.5, 0.62, FORMULAS[method], ha="center", va="center",
                    fontsize=12.5, transform=ax.transAxes)
            ax.text(0.5, 0.08, FORMULA_CRITERION, ha="center", va="center",
                    fontsize=8.5, color=t["muted"], transform=ax.transAxes)
        self.formula_canvas.draw()

        # Trim the internal photo to the exact render size (grow is handled by
        # Tk automatically; shrink is not) — this is the actual bug fix.
        try:
            self.formula_canvas._tkphoto.configure(
                width=round(wpx),
                height=round(height_in * self.formula_fig.dpi))
        except (AttributeError, tk.TclError):
            pass  # photo attribute renamed/removed in some matplotlib version

    def _set_status(self, lines):
        """Replace the content of the (read-only) status box.
        `lines` is a list of (tag, text) pairs. The lines are remembered so
        the box can be re-rendered with new colours when the theme toggles."""
        self._last_status_lines = lines
        self.status_text.configure(state="normal")
        self.status_text.delete("1.0", "end")
        for tag, text in lines:
            self.status_text.insert("end", text + "\n", tag)
        self.status_text.configure(state="disabled")

    def _configure_tree(self, n):
        """Adjust the Treeview columns to the current system size."""
        cols = ["k"] + [f"x{j + 1}" for j in range(n)] + ["err"]
        self.tree["columns"] = cols
        self.tree.heading("k", text="k")
        self.tree.column("k", width=48, minwidth=40, anchor="center",
                         stretch=False)
        for j in range(n):
            c = f"x{j + 1}"
            self.tree.heading(c, text=f"x{SUBSCRIPTS[j]}")
            self.tree.column(c, width=105, minwidth=70, anchor="e")
        self.tree.heading("err", text="Error (‖·‖∞)")
        self.tree.column("err", width=130, minwidth=95, anchor="e")

    def _populate_table(self):
        """Fill the iteration table from the result of the selected method."""
        if not self.last_results:
            return
        res = self.last_results.get(self.table_method_var.get())
        if res is None:
            return
        self._configure_tree(len(res["final_x"]))
        self.tree.delete(*self.tree.get_children())
        for k, x, err in res["history"]:
            values = [str(k)] + [f"{v:.6f}" for v in x] + \
                     ["—" if err is None else f"{err:.6e}"]
            tags = ("even",) if k % 2 == 0 else ()
            self.tree.insert("", "end", values=values, tags=tags)

    # =============================================================== plotting
    def _plot_placeholder(self):
        """Empty chart with a hint, shown before the first Solve."""
        self._last_plot = None              # nothing to re-render on toggle
        t = self._theme()
        self.fig.set_facecolor(t["card"])
        self.fig.clf()
        ax = self.fig.add_subplot(111)
        ax.text(0.5, 0.5, "Solve a system to see the convergence history",
                ha="center", va="center", fontsize=11, color=t["muted"],
                transform=ax.transAxes)
        ax.set_xticks([])
        ax.set_yticks([])
        self.canvas.draw()

    def _plot_results(self, results, methods, tol, omega):
        """Plot error vs. iteration (log scale); all curves if comparing."""
        self._last_plot = (results, methods, tol, omega)   # for theme toggle
        t = self._theme()
        curve_colors = self._method_colors()
        self.fig.set_facecolor(t["card"])
        self.fig.clf()
        ax = self.fig.add_subplot(111)
        compare = len(methods) > 1
        floor = max(tol * 1e-6, 1e-16)      # keeps log(0) from exploding

        for m in methods:
            errs = []
            for e in results[m]["errors"]:
                if not math.isfinite(e):
                    errs.append(1e12)        # clip diverged points to the top
                else:
                    errs.append(min(max(e, floor), 1e12))
            label = m if not compare else (
                f"{m} (ω = {omega:g})" if m == METHOD_SOR else m)
            ax.plot(range(1, len(errs) + 1), errs, marker="o", ms=3.5,
                    lw=1.6, color=curve_colors[m], label=label)

        # Tolerance reference line
        ax.axhline(tol, color=t["line"], ls="--", lw=1.1,
                   label=f"tolerance ε = {tol:g}")

        ax.set_yscale("log")
        ax.set_xlabel("iteration  k", fontsize=9)
        ax.set_ylabel(r"$\|x^{(k)}-x^{(k-1)}\|_{\infty}$", fontsize=9)
        ax.set_title("Convergence comparison of the three methods"
                     if compare else f"Convergence — {methods[0]}",
                     fontsize=10)
        ax.grid(True, which="both", alpha=0.25)
        ax.xaxis.set_major_locator(MaxNLocator(integer=True))
        ax.tick_params(labelsize=8.5)
        ax.legend(fontsize=8, loc="best")
        self.fig.tight_layout()
        self.canvas.draw()

    # ============================================================ input parsing
    def _collect_inputs(self):
        """Read and validate every field. Raises InputError on any problem."""
        problems = []

        def to_float(raw, label):
            raw = raw.strip()
            if not raw:
                problems.append(f"• {label}: empty cell.")
                return None
            try:
                val = float(raw)
            except ValueError:
                problems.append(f"• {label}: '{raw}' is not a valid number.")
                return None
            if not math.isfinite(val):
                problems.append(f"• {label}: value must be finite.")
                return None
            return val

        n = self.current_n
        A, b, x0 = np.zeros((n, n)), np.zeros(n), np.zeros(n)

        for i in range(n):
            for j in range(n):
                v = to_float(self.a_vars[i][j].get(), f"A({i + 1},{j + 1})")
                if v is None:
                    continue
                A[i, j] = v
        for i in range(n):
            v = to_float(self.b_vars[i].get(), f"b({i + 1})")
            if v is not None:
                b[i] = v
            v = to_float(self.x0_vars[i].get(), f"x0({i + 1})")
            if v is not None:
                x0[i] = v

        tol = to_float(self.tol_var.get(), "Tolerance ε")
        if tol is not None and tol <= 0:
            problems.append("• Tolerance ε must be strictly positive.")
            tol = None

        maxit_f = to_float(self.maxit_var.get(), "Max iterations")
        maxit = None
        if maxit_f is not None:
            if maxit_f != int(maxit_f) or maxit_f < 1:
                problems.append("• Max iterations must be a positive integer.")
            else:
                maxit = int(maxit_f)

        method = self.method_var.get()
        omega = None
        if method in (METHOD_SOR, METHOD_COMPARE):
            omega = to_float(self.omega_var.get(), "Relaxation ω")
            if omega is not None and not (0.0 < omega < 2.0):
                problems.append(
                    f"• Relaxation ω must satisfy 0 < ω < 2 (got {omega:g}).")
                omega = None

        if problems:
            raise InputError("Please fix the following input problems:\n\n"
                             + "\n".join(problems))
        return A, b, x0, tol, maxit, omega, method

    # ================================================================= actions
    def _on_solve(self):
        """Main action: validate, check dominance, run the solver, update UI."""
        try:
            A, b, x0, tol, maxit, omega, method = self._collect_inputs()
        except InputError as exc:
            messagebox.showerror("Invalid input", str(exc))
            return
        except Exception:                       # never crash the GUI silently
            import traceback
            traceback.print_exc()
            messagebox.showerror("Unexpected error",
                                 "Could not read the inputs — see the console "
                                 "for details.")
            return

        # ---- diagonal dominance check + automatic row swapping --------------
        notes = []
        strict_now, weak_now = dominance_flags(A)
        applied_perm = None
        if strict_now:
            notes.append(("ok", "✔ Matrix A is strictly diagonally dominant — "
                                "convergence of all three methods is guaranteed."))
        else:
            perm, kind = find_dominant_permutation(A)
            diag_zero = bool(np.any(np.diag(A) == 0))

            def perm_note(tag, intro):
                order = ", ".join(str(p + 1) for p in perm)
                notes.append((tag, f"{intro} New row order comes from original "
                                   f"rows:  {order}."))

            if kind == "strict":
                applied_perm = perm
                perm_note("ok", "✔ Rows were swapped to achieve STRICT diagonal "
                                "dominance — convergence guaranteed.")
            elif kind == "weak":
                if weak_now and not diag_zero:
                    notes.append(("warn", "⚠ Matrix A is only WEAKLY (not strictly) "
                                          "diagonally dominant — convergence is "
                                          "likely but not guaranteed."))
                else:
                    applied_perm = perm
                    perm_note("warn", "⚠ Rows were swapped to achieve weak "
                                      "diagonal dominance — convergence is "
                                      "likely but not guaranteed.")
            elif kind == "nonzero":
                if diag_zero:
                    applied_perm = perm
                    perm_note("err", "⚠ Rows were swapped to remove zeros from "
                                     "the diagonal, but no arrangement is "
                                     "diagonally dominant — the iteration may "
                                     "diverge.")
                else:
                    notes.append(("err", "✖ Matrix A is not diagonally dominant "
                                         "and no row swap can improve it — the "
                                         "iteration may diverge."))
            else:
                messagebox.showerror(
                    "Zero pivot",
                    "Matrix A has a zero on the diagonal in every possible row "
                    "arrangement, so the iterative methods would divide by "
                    "zero.\n\nPlease change A so that a full non-zero diagonal "
                    "is possible.")
                return

        # Apply the chosen permutation to the arrays AND sync the input grid,
        # so the user always sees exactly the system that was solved.
        if applied_perm is not None:
            rows = list(applied_perm)
            A, b = A[rows, :], b[rows]
            self._write_back_permutation(applied_perm)

        # ---- run the solver(s) ----------------------------------------------
        methods = ALL_METHODS if method == METHOD_COMPARE else [method]
        results = {}
        for m in methods:
            results[m] = solve_iterative(A, b, x0, m, tol, maxit, omega)
        self.last_results = results

        # Pick the fastest converged method for the default table view.
        converged_list = [m for m in methods if results[m]["converged"]]
        best_m = (min(converged_list, key=lambda m: results[m]["iterations"])
                  if converged_list else methods[0])
        self.table_method_var.set(best_m)
        self.table_combo.configure(
            state="readonly" if method == METHOD_COMPARE else "disabled")

        # ---- update table, chart, status box, summary ------------------------
        self._populate_table()
        self._plot_results(results, methods, tol, omega)

        display = method if method != METHOD_SOR else f"{METHOD_SOR} (ω = {omega:g})"
        lines = [("h", f"Method:  {display}")]
        lines.extend(notes)
        for m in methods:
            r = results[m]
            mark = "ok" if r["converged"] else ("err" if r["diverged"] else "warn")
            symbol = "✔" if r["converged"] else ("✖" if r["diverged"] else "⚠")
            lines.append((mark, f"{symbol} {m}:  {r['message']}"))

        if converged_list:
            x_star = results[best_m]["final_x"]
            if np.all(np.isfinite(x_star)):
                residual = float(np.max(np.abs(A @ x_star - b)))
                sol = "   ".join(f"x{SUBSCRIPTS[i]} = {v:.6f}"
                                 for i, v in enumerate(x_star))
                lines.append(("plain", f"Solution ({best_m}, "
                                       f"{results[best_m]['iterations']} it.):  {sol}"))
                lines.append(("plain",
                              f"Residual check:  ‖A·x* − b‖∞ = {residual:.3e}"))
        else:
            lines.append(("err", "No method produced a converged solution — "
                                 "try a larger ω in (1, 2), more iterations, or "
                                 "check that A is diagonally dominant."))
        self._set_status(lines)

        # ---- one-line summary under the chart --------------------------------
        if method == METHOD_COMPARE:
            parts = []
            for m in ALL_METHODS:
                r = results[m]
                if r["converged"]:
                    parts.append(f"{m}: {r['iterations']} it.")
                elif r["diverged"]:
                    parts.append(f"{m}: diverged")
                else:
                    parts.append(f"{m}: no convergence in {maxit} it.")
            extra = (f"    →    fastest: {best_m} "
                     f"({results[best_m]['iterations']} iterations)"
                     if converged_list else "")
            self.summary_var.set("   |   ".join(parts) + extra)
        else:
            self.summary_var.set(f"{method}: {results[method]['message']}")

    def _write_back_permutation(self, perm):
        """Reorder the raw text in the A and b input fields after a row swap,
        so the grid shows exactly the system that was solved."""
        n = len(perm)
        new_a = [[self.a_vars[perm[i]][j].get() for j in range(n)]
                 for i in range(n)]
        new_b = [self.b_vars[perm[i]].get() for i in range(n)]
        for i in range(n):
            for j in range(n):
                self.a_vars[i][j].set(new_a[i][j])
            self.b_vars[i].set(new_b[i])

    def _on_load_example(self):
        """Fill the grid with the classic 4×4 strictly diagonally dominant
        textbook system whose exact solution is x = (1, 2, −1, 1)."""
        self.size_var.set("4")                  # triggers rebuild if needed
        self.current_n = 4
        self._rebuild_input_grid()

        example_a = [["10", "-1", "2", "0"],
                     ["-1", "11", "-1", "3"],
                     ["2", "-1", "10", "-1"],
                     ["0", "3", "-1", "8"]]
        example_b = ["6", "25", "-11", "15"]
        for i in range(4):
            for j in range(4):
                self.a_vars[i][j].set(example_a[i][j])
            self.b_vars[i].set(example_b[i])
            self.x0_vars[i].set("0")

        self._configure_tree(4)
        self._set_status([
            ("h", "Example loaded — 4×4 strictly diagonally dominant system."),
            ("plain", "Known exact solution:  x₁ = 1,  x₂ = 2,  x₃ = −1,  "
                      "x₄ = 1.   Press Solve to iterate."),
        ])

    def _on_clear(self):
        """Reset every field and output back to the initial state."""
        self.size_var.set("3")
        self.current_n = 3
        self._rebuild_input_grid(reset=True)   # wipe values, restore template
        self.tol_var.set("0.0001")
        self.maxit_var.set("100")
        self.omega_var.set("1.25")
        self.method_var.set(METHOD_JACOBI)
        self._on_method_change()
        self.last_results = None
        self.summary_var.set("")
        self._configure_tree(3)
        self.table_combo.configure(state="disabled")
        self.table_method_var.set(METHOD_JACOBI)
        self._plot_placeholder()
        self._set_status(READY_LINES)


# =============================================================================
#  ENTRY POINT
# =============================================================================
def _apply_tk_scaling(root):
    """Tell Tk the real screen density so point-based fonts render natively."""
    try:
        import ctypes
        dpi = float(ctypes.windll.user32.GetDpiForSystem())
        root.tk.call("tk", "scaling", dpi / 72.0)
    except Exception:
        pass


def main():
    # Modern themed window (ttkbootstrap handles DPI awareness internally).
    root = ttkb.Window(title=APP_TITLE, themename=THEME_LIGHT,
                       size=(1360, 900), minsize=(1240, 800))

    # Centre the window on the screen.
    root.update_idletasks()
    x = max((root.winfo_screenwidth() - 1360) // 2, 0)
    y = max((root.winfo_screenheight() - 900) // 2, 0)
    root.geometry(f"+{x}+{y}")

    _apply_tk_scaling(root)

    IterativeSolverApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
