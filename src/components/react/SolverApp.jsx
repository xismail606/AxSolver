import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

/* Layout effects run before paint (so a re-solve never flashes stale numbers),
   but they do not exist during the server render. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
import { BookmarkPlus, Check, FileDown, Play, Printer, RotateCcw, Trash, Zap } from "lucide-react";
import {
  METHOD_LABEL,
  METHOD_LIST,
  dominanceFlags,
  findDominantPermutation,
  fmt6,
  fmtErr,
  residualInf,
  solveIterative,
} from "../../lib/solver.js";
import {
  MAX_SAVED,
  STORAGE_KEY,
  buildEntry,
  clearSaved,
  formatStamp,
  readSaved,
  removeEntry,
  saveEntry,
} from "../../lib/savedSolutions.js";
import ConvergenceChart from "./ConvergenceChart";
import FormulaPanel from "./FormulaPanel";
import IterationTable from "./IterationTable";
import PrintSheet from "./PrintSheet";

const METHOD_SHORT = { jacobi: "Jacobi", seidel: "Seidel", sor: "SOR" };

const methodTitle = (m) => (m === "compare" ? "Compare All" : METHOD_LABEL[m] || m);

/* Live re-solve watches parameters only — cell edits stay manual. */
const paramSignature = ({ n, method, tol, maxIter, omega }) =>
  JSON.stringify([n, method, tol, maxIter, omega]);

const CURVE_COLORS = {
  jacobi: "#ff7386", // error  family
  seidel: "#8eafff", // primary
  sor: "#55cf8a",    // success
};

/* System size limits — the user picks any n in this range. */
const MIN_N = 2;
const MAX_N = 10;

/* Upper bound for maxIter — history rows and chart points are all kept/rendered. */
const MAX_ITER_CAP = 100000;

/** Fresh cells: tridiag(1,4,1), b chosen so the exact solution is x = (1,…,1). */
function template(n) {
  const A = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) =>
      i === j ? "4" : Math.abs(i - j) === 1 ? "1" : "0"
    )
  );
  const b = Array.from({ length: n }, (_, i) =>
    i === 0 || i === n - 1 ? "5" : "6"
  );
  return { A, b, x0: Array(n).fill("0") };
}

/** Resize preserving the overlapping region of the previous cells. */
function resizeCells(prev, n) {
  const fresh = template(n);
  const pick = (v, d) => (v !== undefined && v !== null ? v : d);
  return {
    A: Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => pick(prev.A[i]?.[j], fresh.A[i][j]))
    ),
    b: Array.from({ length: n }, (_, i) => pick(prev.b[i], fresh.b[i])),
    x0: Array.from({ length: n }, (_, i) => pick(prev.x0[i], fresh.x0[i])),
  };
}

function parseField(raw, label, problems) {
  const s = String(raw).trim();
  if (s === "") {
    problems.push(`${label}: empty cell.`);
    return null;
  }
  const v = Number(s);
  if (!Number.isFinite(v)) {
    problems.push(`${label}: '${s}' is not a valid number.`);
    return null;
  }
  return v;
}

/**
 * Validate the grid, apply diagonal-dominance handling and run the solver(s).
 * Pure — every state change it implies is returned to the caller, so a saved
 * system can be restored and solved in one shot.
 *
 * @returns {{ ok:false, invalid:Set<string>, notice:{tag:string, texts:string[]} }
 *        | { ok:true, invalid:Set<string>, notice:object|null, result:object,
 *            cells:object|null, tableMethod:string }}
 */
function computeSolve({
  n: size,
  cells: grid,
  method: meth,
  tol: tolRaw,
  maxIter: maxIterRaw,
  omega: omegaRaw,
}) {
  const problems = [];
  const bad = new Set();
  const A = Array.from({ length: size }, () => Array(size).fill(0));
  const b = Array(size).fill(0);
  const x0 = Array(size).fill(0);

  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      const v = parseField(grid.A[i][j], `A(${i + 1},${j + 1})`, problems);
      if (v === null) bad.add(`A-${i}-${j}`);
      else A[i][j] = v;
    }
    const vb = parseField(grid.b[i], `b(${i + 1})`, problems);
    if (vb === null) bad.add(`b-${i}`);
    else b[i] = vb;
    const vx = parseField(grid.x0[i], `x₀(${i + 1})`, problems);
    if (vx === null) bad.add(`x0-${i}`);
    else x0[i] = vx;
  }

  const tolV = parseField(tolRaw, "Tolerance ε", problems);
  if (tolV !== null && tolV <= 0) {
    problems.push("Tolerance ε must be strictly positive.");
    bad.add("tol");
  }
  const maxIterV = parseField(maxIterRaw, "Max iterations", problems);
  if (maxIterV !== null && (!Number.isInteger(maxIterV) || maxIterV < 1)) {
    problems.push("Max iterations must be a positive integer.");
    bad.add("maxIter");
  }
  // The full iteration history is kept in state and rendered as table rows /
  // chart points — an absurd cap would freeze (or crash) the tab.
  if (maxIterV !== null && maxIterV > MAX_ITER_CAP) {
    problems.push(`Max iterations is limited to ${MAX_ITER_CAP.toLocaleString("en-US")} to keep the page responsive.`);
    bad.add("maxIter");
  }
  const needsOmega = meth === "sor" || meth === "compare";
  let omegaV = 1.0;
  if (needsOmega) {
    omegaV = parseField(omegaRaw, "Relaxation ω", problems);
    if (omegaV !== null && !(omegaV > 0 && omegaV < 2)) {
      problems.push(`Relaxation ω must satisfy 0 < ω < 2 (got ${omegaV}).`);
      bad.add("omega");
    }
  }

  if (problems.length > 0) {
    return { ok: false, invalid: bad, notice: { tag: "err", texts: problems } };
  }

  /* ---- diagonal dominance + automatic row swapping ---- */
  const notes = [];
  const flags = dominanceFlags(A);
  let effectiveA = A.map((r) => r.slice());
  let effectiveB = b.slice();
  let permutedCells = null;

  /* Mirror an automatic row permutation back into the visible input grid. */
  const applyPermutation = (perm) => {
    effectiveA = perm.map((r) => A[r].slice());
    effectiveB = perm.map((r) => b[r]);
    permutedCells = {
      A: perm.map((r) => grid.A[r].slice()),
      b: perm.map((r) => grid.b[r]),
      x0: grid.x0.slice(),
    };
  };

  if (flags.strict) {
    // strictly dominant — guaranteed convergence, nothing to warn about
  } else {
    const { perm, kind } = findDominantPermutation(A);
    const diagZero = A.some((row, i) => row[i] === 0);
    const order = perm ? perm.map((p) => p + 1).join(", ") : "";

    if (kind === "strict") {
      applyPermutation(perm);
      notes.push({ tag: "ok", text: `Rows were swapped (new order ← original rows: ${order}) to achieve STRICT diagonal dominance — convergence guaranteed.` });
    } else if (kind === "weak") {
      if (flags.weak && !diagZero) {
        notes.push({ tag: "warn", text: "Matrix A is only weakly (not strictly) diagonally dominant — convergence is likely but not guaranteed." });
      } else {
        applyPermutation(perm);
        notes.push({ tag: "warn", text: `Rows were swapped (new order ← original rows: ${order}) to achieve weak diagonal dominance — convergence is likely but not guaranteed.` });
      }
    } else if (kind === "nonzero") {
      if (diagZero) {
        applyPermutation(perm);
        notes.push({ tag: "err", text: `Rows were swapped (new order ← original rows: ${order}) to remove zeros from the diagonal, but no arrangement is diagonally dominant — the iteration may diverge.` });
      } else {
        notes.push({ tag: "err", text: "Matrix A is not diagonally dominant and no row swap can improve it — the iteration may diverge." });
      }
    } else {
      return {
        ok: false,
        invalid: new Set(),
        notice: { tag: "err", texts: ["Zero pivot: A has a zero on the diagonal in every possible row arrangement — the iterative methods would divide by zero. Fix A so a full non-zero diagonal is possible."] },
      };
    }
  }

  /* ---- run the solver(s) ---- */
  const methods = meth === "compare" ? METHOD_LIST : [meth];
  const byMethod = {};
  for (const m of methods) {
    byMethod[m] = solveIterative(effectiveA, effectiveB, x0, m, tolV, maxIterV, omegaV);
  }

  const convergedList = methods.filter((m) => byMethod[m].converged);
  const best = convergedList.length
    ? convergedList.reduce((a, c) => (byMethod[c].iterations < byMethod[a].iterations ? c : a))
    : methods[0];

  /* Only warnings / errors become a slim notice banner — a clean solve
     speaks through the stats, chart and table instead. */
  const problemNotes = notes.filter((nt) => nt.tag !== "ok");
  if (!convergedList.length) {
    problemNotes.push({
      tag: "err",
      text: "No method produced a converged solution — try ω closer to 2, more iterations, or check diagonal dominance.",
    });
  }

  return {
    ok: true,
    invalid: new Set(),
    notice: problemNotes.length ? { tag: problemNotes[0].tag, texts: problemNotes.map((nt) => nt.text) } : null,
    result: {
      byMethod,
      methods,
      tol: tolV,
      omega: omegaV,
      maxIter: maxIterV,
      best,
      A: effectiveA,
      b: effectiveB,
      x0: x0.slice(),
    },
    cells: permutedCells,
    tableMethod: best,
  };
}

/* A labelled row of input cells, all equal width, aligned across A/b/x0. */
function CellRow({ label, children }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-9 shrink-0 text-right font-mono text-[14px] font-semibold text-accent">
        {label}
      </span>
      {children}
    </div>
  );
}

const cellClass = (invalidKey) =>
  `h-11 w-full min-w-0 max-w-[150px] flex-1 rounded-lg border bg-code px-2 text-center font-mono text-[15px] text-code-ink outline-none transition-colors focus:border-primary/70 focus:ring-1 focus:ring-primary/40 ${
    invalidKey ? "border-error/80 ring-1 ring-error/40" : "border-white/10"
  }`;

/* Inner sub-card of the control stack. */
function ControlBlock({ title, children }) {
  return (
    <section className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <h4 className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-code-faint">
        {title}
      </h4>
      {children}
    </section>
  );
}

/* ---------------- saved-solutions library card ---------------- */

const entryTitle = (entry) => `${methodTitle(entry.method)} · n = ${entry.n}`;

function savedSummary(entry) {
  const summary = entry.summary;
  if (!summary || !Array.isArray(summary.methods) || summary.methods.length === 0) {
    return "no summary";
  }
  return summary.methods
    .map((item) => {
      const status = item.converged
        ? `${item.iterations} it.`
        : item.diverged
          ? "diverged"
          : "no convergence";
      return `${METHOD_SHORT[item.method] || item.method} ${status}`;
    })
    .join(" · ");
}

function SavedSolutions({ saved, onOpen, onPrint, onDelete, onClear }) {
  return (
    <section id="saved" className="spot scroll-mt-24 rounded-[18px] border border-white/[0.07] bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          saved solutions
        </h3>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-faint">
            {saved.length} / {MAX_SAVED} · local to this browser
          </span>
          {saved.length > 0 && (
            <button
              type="button"
              className="font-mono text-[11px] text-faint underline decoration-dotted underline-offset-4 transition-colors hover:text-error"
              onClick={onClear}
            >
              clear all
            </button>
          )}
        </div>
      </div>

      {saved.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5 text-center font-mono text-[12px] leading-relaxed text-code-faint">
          $ nothing saved yet — solve a system and press <span className="text-code-ink">Save</span>.
          <br />
          kept in this browser only; clearing the browser&apos;s site data deletes it.
        </p>
      ) : (
        <ul className="mt-4 max-h-[330px] space-y-1 overflow-y-auto pr-1">
          {saved.map((entry, idx) => (
            <li
              key={entry.id}
              className="flex items-center gap-2 rounded-xl border border-transparent px-2 py-2 transition-colors hover:border-white/[0.08] hover:bg-white/[0.03]"
            >
              <button
                type="button"
                className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                onClick={() => onOpen(entry)}
                aria-label={`Open saved solution ${entryTitle(entry)}`}
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-code font-mono text-[11.5px] text-accent">
                  {idx + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium text-ink transition-colors group-hover:text-primary">
                    {entryTitle(entry)}
                  </span>
                  <span className="block truncate font-mono text-[10.5px] text-faint">
                    {formatStamp(entry.savedAt) || "saved"} · ε = {entry.tol} · {savedSummary(entry)}
                  </span>
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onPrint(entry)}
                  title="Print / save as PDF"
                  aria-label={`Export saved solution ${entryTitle(entry)} as PDF`}
                >
                  <Printer size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-danger"
                  onClick={() => onDelete(entry)}
                  title="Delete this saved solution"
                  aria-label={`Delete saved solution ${entryTitle(entry)}`}
                >
                  <Trash size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------------- final solution vector ---------------- */

function SolutionPanel({ result }) {
  const valueText = (v) => (Number.isFinite(v) ? fmt6(v) : String(v));
  return (
    <section id="solution" className="spot rounded-[18px] border border-white/[0.07] bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          solution x*
        </h3>
        <span className="font-mono text-[11px] text-faint">residual ‖A·x* − b‖∞</span>
      </div>
      <div className="mt-4 space-y-3">
        {result.methods.map((m) => {
          const r = result.byMethod[m];
          const residual = residualInf(result.A, result.b, r.finalX);
          const color = r.converged ? "text-success" : r.diverged ? "text-error" : "text-warning";
          return (
            <div key={m} className="rounded-xl border border-white/[0.06] bg-code px-4 py-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="font-mono text-[11.5px] text-code-faint">
                  {METHOD_LABEL[m]}
                  {m === "sor" ? ` · ω = ${result.omega}` : ""}
                </span>
                <span className={`font-mono text-[11px] ${color}`}>
                  {r.converged
                    ? `converged · ${r.iterations} it.`
                    : r.diverged
                      ? "diverged"
                      : `no convergence in ${result.maxIter} it.`}
                  {residual !== null && residual < Infinity ? ` · r∞ = ${fmtErr(residual)}` : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-mono text-[13.5px] text-code-ink" dir="ltr">
                <span className="text-code-faint">x⁽*⁾ =</span>
                <span className="text-code-faint">(</span>
                {r.finalX.map((v, j) => (
                  <span key={j} className="rounded-md border border-white/[0.08] bg-surface px-2 py-[3px]">
                    {valueText(v)}
                  </span>
                ))}
                <span className="text-code-faint">)</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function SolverApp() {
  const [n, setN] = useState(3);
  const [cells, setCells] = useState(() => template(3));
  const [method, setMethod] = useState("jacobi");
  const [tol, setTol] = useState("0.0001");
  const [maxIter, setMaxIter] = useState("100");
  const [omega, setOmega] = useState("1.25");
  const [invalid, setInvalid] = useState(() => new Set());
  const [notice, setNotice] = useState(null); // { tag: "err"|"warn", texts[] } — only for problems
  const [result, setResult] = useState(null); // { byMethod, methods, tol, omega, maxIter, best, A, b, x0 }
  const [tableMethod, setTableMethod] = useState("jacobi");
  const [saved, setSaved] = useState([]); // localStorage library (filled after hydration)
  const [saveMsg, setSaveMsg] = useState(null); // { tag: "ok"|"err", text }
  const [printData, setPrintData] = useState(null); // report printed on the next tick
  const lastSigRef = useRef(""); // params of the latest solve — skips a duplicate live re-solve
  const omegaNeeded = method === "sor" || method === "compare";
  const cols = Array.from({ length: n }, (_, j) => j);

  /* ---------------- field helpers ---------------- */
  /* Matrix cells and vector cells have different shapes, so each gets its
     own setter. A shared (kind, i, j, value) signature previously let the
     b/x0 call sites pass the value into `j`, storing undefined in the state. */
  const setA = (i, j, value) => {
    setCells((prev) => {
      const A = prev.A.map((row) => row.slice());
      A[i][j] = value;
      return { ...prev, A };
    });
  };

  /* key is "b" or "x0" — single-index vectors. */
  const setVec = (key, i, value) => {
    setCells((prev) => {
      const vec = prev[key].slice();
      vec[i] = value;
      return { ...prev, [key]: vec };
    });
  };

  const changeSize = (newN) => {
    const v = Math.round(Number(newN));
    if (!Number.isFinite(v)) return;
    const clamped = Math.min(MAX_N, Math.max(MIN_N, v));
    if (clamped === n) return;
    setN(clamped);
    setCells((prev) => resizeCells(prev, clamped));
    setInvalid(new Set());
    setNotice(null);
    // NOTE: results are intentionally NOT cleared — the effect below
    // re-solves automatically once a solve already happened.
  };

  const reset = () => {
    setN(3);
    setCells(template(3));
    setMethod("jacobi");
    setTol("0.0001");
    setMaxIter("100");
    setOmega("1.25");
    setResult(null);
    setNotice(null);
    setInvalid(new Set());
  };

  /* ---------------- solve ---------------- */
  const currentInput = () => ({ n, cells, method, tol, maxIter, omega });

  /* Apply a computeSolve() outcome to the screen. */
  const applyOutcome = (out) => {
    if (!out.ok) {
      setInvalid(out.invalid);
      setNotice(out.notice);
      return false;
    }
    if (out.cells) setCells(out.cells); // rows were swapped for dominance
    setInvalid(out.invalid);
    setNotice(out.notice);
    setResult(out.result);
    setTableMethod(out.tableMethod);
    return true;
  };

  const solve = () => {
    const input = currentInput();
    lastSigRef.current = paramSignature(input);
    applyOutcome(computeSolve(input));
  };

  /* ---------------- saved solutions (browser storage) ---------------- */
  const saveCurrent = () => {
    const input = currentInput();
    const out = computeSolve(input);
    if (!out.ok) {
      applyOutcome(out);
      setSaveMsg({ tag: "err", text: "Fix the highlighted inputs, then solve again before saving." });
      return;
    }
    applyOutcome(out);
    lastSigRef.current = paramSignature(input);

    const entry = buildEntry({
      ...input,
      cells: out.cells ?? input.cells,
      result: out.result,
    });
    const written = saveEntry(entry);
    if (!written.ok) {
      setSaveMsg({
        tag: "err",
        text:
          written.reason === "quota"
            ? "Browser storage is full — delete a few saved solutions and try again."
            : "This browser blocks local storage, so the system could not be saved.",
      });
      return;
    }
    setSaved(written.list);
    setSaveMsg({ tag: "ok", text: "Saved in this browser — cleared only with the browser's site data." });
  };

  const loadEntry = (entry) => {
    const input = {
      n: entry.n,
      cells: entry.cells,
      method: entry.method,
      tol: entry.tol,
      maxIter: entry.maxIter,
      omega: entry.omega,
    };
    setN(input.n);
    setCells(input.cells);
    setMethod(input.method);
    setTol(input.tol);
    setMaxIter(input.maxIter);
    setOmega(input.omega);
    setInvalid(new Set());
    setNotice(null);
    setSaveMsg(null);
    lastSigRef.current = paramSignature(input);
    applyOutcome(computeSolve(input));
    document.getElementById("solver")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const deleteEntry = (entry) => {
    const written = removeEntry(entry.id);
    setSaved(written.list);
    if (!written.ok) {
      setSaveMsg({ tag: "err", text: "Could not update browser storage." });
    }
  };

  const clearLibrary = () => {
    if (saved.length === 0) return;
    if (!window.confirm("Delete all saved solutions from this browser? This cannot be undone.")) return;
    const written = clearSaved();
    setSaved(written.list);
    if (!written.ok) {
      setSaveMsg({ tag: "err", text: "Could not clear browser storage." });
    }
  };

  /* ---------------- PDF export (browser print → save as PDF) ---------------- */
  const printCurrent = () => {
    const input = currentInput();
    const out = computeSolve(input);
    if (!out.ok) {
      applyOutcome(out);
      setSaveMsg({ tag: "err", text: "Fix the highlighted inputs before exporting a PDF." });
      return;
    }
    applyOutcome(out);
    lastSigRef.current = paramSignature(input);
    setPrintData({
      label: `${methodTitle(input.method)} · n = ${input.n}`,
      savedAt: null,
      method: input.method,
      result: out.result,
    });
  };

  const printEntry = (entry) => {
    const input = {
      n: entry.n,
      cells: entry.cells,
      method: entry.method,
      tol: entry.tol,
      maxIter: entry.maxIter,
      omega: entry.omega,
    };
    const out = computeSolve(input);
    if (!out.ok) {
      setSaveMsg({ tag: "err", text: "This saved system no longer solves — open it to inspect the inputs." });
      return;
    }
    setSaveMsg(null);
    setPrintData({
      label: `${methodTitle(entry.method)} · n = ${entry.n}`,
      savedAt: entry.savedAt,
      method: entry.method,
      result: out.result,
    });
  };

  /* ---------------- effects ---------------- */

  /* localStorage is read after hydration — reading it during render would
     desync the server-rendered markup. */
  useEffect(() => {
    setSaved(readSaved());
    const sync = (event) => {
      if (event.key === STORAGE_KEY) setSaved(readSaved());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!saveMsg) return undefined;
    const timer = window.setTimeout(() => setSaveMsg(null), 4500);
    return () => window.clearTimeout(timer);
  }, [saveMsg]);

  /* The report sheet is rendered first, then the browser print dialog opens. */
  useEffect(() => {
    if (!printData) return undefined;
    const clear = () => setPrintData(null);
    window.addEventListener("afterprint", clear);
    const timer = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clear);
    };
  }, [printData]);

  /* ---------------- live re-solve ----------------
     Once a solve has happened, changing size / method / parameters
     re-runs the solve immediately instead of wiping the results.
     Restoring a saved system already solved it, so an unchanged
     parameter signature is skipped (no duplicate work).             */
  useIsomorphicLayoutEffect(() => {
    if (result === null) return; // nothing solved yet — Solve stays manual
    if (paramSignature({ n, method, tol, maxIter, omega }) === lastSigRef.current) return;
    solve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, method, tol, maxIter, omega]);

  /* ---------------- derived chart series ---------------- */
  const chartSeries = useMemo(() => {
    if (!result) return [];
    if (result.methods.length > 1) {
      return result.methods.map((m) => ({
        name: m === "sor" ? `SOR (ω = ${result.omega})` : METHOD_LABEL[m],
        color: CURVE_COLORS[m],
        errors: result.byMethod[m].errors,
      }));
    }
    const m = result.methods[0];
    return [{
      name: METHOD_LABEL[m] + (m === "sor" ? ` (ω = ${result.omega})` : ""),
      color: CURVE_COLORS[m],
      errors: result.byMethod[m].errors,
    }];
  }, [result]);

  /* The selected parameters can change one render before the live re-solve
     lands; fall back to a method the current result actually contains so the
     transient render never reads an undefined entry. */
  const tableResult = result
    ? result.byMethod[tableMethod] ?? result.byMethod[result.methods[0]] ?? null
    : null;
  const isCompare = method === "compare";
  /* Summary is only shown once the result matches the selected method. */
  const activeResult = result && !isCompare ? result.byMethod[method] : null;

  /* ---------------- render ---------------- */
  return (
    /* translate="no": page translators (Chrome auto-translate etc.) rewrite the
       translated text nodes, which can corrupt React's hydrated DOM and blank
       the whole island. Math content must stay verbatim anyway. */
    <>
      <div className="live-ui flex flex-col gap-6" translate="no">
      {/* ============ ONE CARD: input + size + method + parameters ============ */}
      <section className="spot rounded-[18px] border border-white/[0.07] bg-surface p-6">
        <h3 className="mb-5 font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          system input · A·x = b
        </h3>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* ---- matrix + actions ---- */}
          <div className="min-w-0">
            <div className="space-y-2.5 overflow-x-auto pb-1">
              {/* column headers */}
              <CellRow label="">
                {cols.map((j) => (
                  <span
                    key={j}
                    className="h-11 flex-1 max-w-[150px] pt-1 text-center font-mono text-[11px] text-faint"
                  >
                    {j + 1}
                  </span>
                ))}
              </CellRow>

              {/* matrix A */}
              {Array.from({ length: n }, (_, i) => (
                <CellRow key={`a${i}`} label={i === 0 ? "A" : String(i + 1)}>
                  {cols.map((j) => (
                    <input
                      key={j}
                      type="text"
                      inputMode="decimal"
                      spellCheck={false}
                      value={cells.A[i][j]}
                      onChange={(e) => setA(i, j, e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && solve()}
                      className={cellClass(invalid.has(`A-${i}-${j}`))}
                      aria-label={`A row ${i + 1} column ${j + 1}`}
                    />
                  ))}
                </CellRow>
              ))}

              {/* vector b — aligned under the matrix columns */}
              <div className="pt-1" />
              <CellRow label="b">
                {cells.b.map((v, i) => (
                  <input
                    key={i}
                    type="text"
                    inputMode="decimal"
                    spellCheck={false}
                    value={v}
                    onChange={(e) => setVec("b", i, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && solve()}
                    className={cellClass(invalid.has(`b-${i}`))}
                    aria-label={`b row ${i + 1}`}
                  />
                ))}
              </CellRow>

              {/* initial guess x0 */}
              <CellRow label="x⁽⁰⁾">
                {cells.x0.map((v, i) => (
                  <input
                    key={i}
                    type="text"
                    inputMode="decimal"
                    spellCheck={false}
                    value={v}
                    onChange={(e) => setVec("x0", i, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && solve()}
                    className={cellClass(invalid.has(`x0-${i}`))}
                    aria-label={`initial guess entry ${i + 1}`}
                  />
                ))}
              </CellRow>
            </div>

            <p className="mt-4 font-mono text-[10.5px] text-faint">
              every cell must contain a number — 3, -1.5, 2e1
            </p>

            {/* actions live right under the matrix */}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-white min-w-[180px] flex-1 sm:flex-none sm:px-10" onClick={solve}>
                <Play size={15} /> Solve
              </button>
              <button type="button" className="btn-dark btn-sm" onClick={reset}>
                <RotateCcw size={14} /> Reset
              </button>
              <button
                type="button"
                className="btn-dark btn-sm"
                onClick={saveCurrent}
                title="Keep this solved system in this browser"
              >
                {saveMsg?.tag === "ok" ? <Check size={14} /> : <BookmarkPlus size={14} />}
                {saveMsg?.tag === "ok" ? "Saved" : "Save"}
              </button>
              <button
                type="button"
                className="btn-dark btn-sm"
                onClick={printCurrent}
                title="Open the print dialog — choose 'Save as PDF'"
              >
                <FileDown size={14} /> PDF
              </button>
            </div>

            {saveMsg && (
              <p
                className={`mt-3 font-mono text-[11.5px] leading-relaxed ${
                  saveMsg.tag === "ok" ? "text-success" : "text-error"
                }`}
                role="status"
              >
                {saveMsg.text}
              </p>
            )}
          </div>

          {/* ---- size / method / parameters (merged into the same card) ---- */}
          <div className="flex flex-col gap-4 lg:border-l lg:border-white/[0.06] lg:pl-6">
            <ControlBlock title="system size (n)">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-dark btn-sm px-3"
                  onClick={() => changeSize(n - 1)}
                  disabled={n <= MIN_N}
                  aria-label="decrease system size"
                >
                  −
                </button>
                <input
                  type="number"
                  min={MIN_N}
                  max={MAX_N}
                  value={n}
                  onChange={(e) => e.target.value !== "" && changeSize(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && solve()}
                  className="h-11 w-[72px] rounded-lg border border-white/10 bg-code px-2 text-center font-mono text-[15px] text-code-ink outline-none transition-colors focus:border-primary/70 focus:ring-1 focus:ring-primary/40"
                  aria-label="system size n"
                />
                <button
                  type="button"
                  className="btn-dark btn-sm px-3"
                  onClick={() => changeSize(n + 1)}
                  disabled={n >= MAX_N}
                  aria-label="increase system size"
                >
                  +
                </button>
              </div>
              <p className="mt-2 font-mono text-[10.5px] text-faint">
                pick any size from {MIN_N} to {MAX_N} — resizing keeps your entries
              </p>
            </ControlBlock>

            <ControlBlock title="method">
              <div className="flex flex-wrap gap-2">
                {METHOD_LIST.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip ${method === m ? "is-active" : ""}`}
                    onClick={() => setMethod(m)}
                  >
                    {METHOD_LABEL[m]}
                  </button>
                ))}
                <button
                  type="button"
                  className={`chip ${isCompare ? "is-active" : ""}`}
                  onClick={() => setMethod("compare")}
                >
                  Compare All
                </button>
              </div>
            </ControlBlock>

            <ControlBlock title="parameters">
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-[13px] text-muted">Tolerance ε</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className={`${cellClass(invalid.has("tol"))} max-w-none`}
                    value={tol}
                    onChange={(e) => setTol(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && solve()}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] text-muted">Max iterations</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className={`${cellClass(invalid.has("maxIter"))} max-w-none`}
                    value={maxIter}
                    onChange={(e) => setMaxIter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && solve()}
                  />
                </label>
                <label className="block" style={{ opacity: omegaNeeded ? 1 : 0.45 }}>
                  <span className="mb-1 block text-[13px] text-muted">
                    Relaxation ω <span className="font-mono text-[11px] text-faint">(0 &lt; ω &lt; 2)</span>
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!omegaNeeded}
                    className={`${cellClass(invalid.has("omega"))} max-w-none ${omegaNeeded ? "" : "cursor-not-allowed"}`}
                    value={omega}
                    onChange={(e) => setOmega(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && solve()}
                  />
                </label>
              </div>
            </ControlBlock>
          </div>
        </div>
      </section>

      {/* ==================== SAVED SOLUTIONS (browser storage) ==================== */}
      <SavedSolutions
        saved={saved}
        onOpen={loadEntry}
        onPrint={printEntry}
        onDelete={deleteEntry}
        onClear={clearLibrary}
      />

      {/* ==================== RESULTS ==================== */}
      <FormulaPanel method={method} />

      {/* slim notice banner — only appears when something is wrong */}
      {notice && (
        <div
          className={`rounded-xl border px-5 py-3.5 font-mono text-[12.5px] leading-relaxed ${
            notice.tag === "err"
              ? "border-error/40 bg-error/10 text-error"
              : "border-warning/40 bg-warning/10 text-warning"
          }`}
          role="alert"
        >
          {notice.texts.map((text, i) => (
            <div key={i}>{text}</div>
          ))}
        </div>
      )}

      {result && (
        <section className="spot rounded-[18px] border border-white/[0.07] bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
              iterations to converge
            </h3>
            {isCompare && (
              <div className="flex flex-wrap gap-2">
                {result.methods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip ${tableMethod === m ? "is-active" : ""}`}
                    onClick={() => setTableMethod(m)}
                  >
                    {METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-stretch gap-6">
            {result.methods.map((m) => {
              const r = result.byMethod[m];
              const value = r.converged
                ? `${r.iterations} it.`
                : r.diverged
                  ? "diverged"
                  : `no conv. (${result.maxIter} it.)`;
              const color = r.converged
                ? (m === result.best ? "text-success" : "text-ink")
                : r.diverged
                  ? "text-error"
                  : "text-warning";
              return (
                <div key={m} className="min-w-[120px]">
                  <div className={`font-mono text-[22px] font-semibold ${color}`}>{value}</div>
                  <div className="mt-0.5 font-mono text-[11.5px] text-faint">
                    {METHOD_LABEL[m]}
                    {m === "sor" ? ` · ω = ${result.omega}` : ""}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {result && <SolutionPanel result={result} />}

      <ConvergenceChart series={chartSeries} tol={result ? result.tol : Number(tol) || 1e-4} />

      {tableResult ? (
        <div id="iterations">
          <IterationTable history={tableResult.history} n={tableResult.finalX.length} />
        </div>
      ) : (
        <div
          id="iterations"
          className="grid h-[180px] place-items-center rounded-[18px] border border-white/[0.07] bg-code font-mono text-[13px] text-code-faint"
        >
          $ iterations table appears here after the first solve
          <span className="caret ml-2" />
        </div>
      )}

      {result && (isCompare || activeResult) && (
        <p className="rounded-full border border-white/[0.07] bg-surface px-5 py-3 font-mono text-[12.5px] text-accent">
          <Zap size={12} className="mr-2 inline text-primary" />
          {isCompare ? compareSummary(result) : `${METHOD_LABEL[method]}: ${activeResult.message}`}
        </p>
      )}
      </div>

      {/* Print-only report — hidden on screen, shown by @media print. */}
      {printData && <PrintSheet data={printData} />}
    </>
  );
}

function compareSummary(result) {
  const parts = result.methods.map((m) => {
    const r = result.byMethod[m];
    if (r.converged) return `${METHOD_LABEL[m]}: ${r.iterations} it.`;
    if (r.diverged) return `${METHOD_LABEL[m]}: diverged`;
    return `${METHOD_LABEL[m]}: no convergence in ${result.maxIter} it.`;
  });
  const converged = result.methods.filter((m) => result.byMethod[m].converged);
  const extra = converged.length
    ? `  →  fastest: ${METHOD_LABEL[result.best]} (${result.byMethod[result.best].iterations} iterations)`
    : "";
  return parts.join("   |   ") + extra;
}
