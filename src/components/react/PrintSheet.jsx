import { METHOD_LABEL, fmtErr, residualInf } from "../../lib/solver.js";
import { formatStamp } from "../../lib/savedSolutions.js";
import PrintChart from "./PrintChart";

/* Print colours — darker than the screen palette so the curves stay visible
   on white paper. */
const PRINT_COLORS = {
  jacobi: "#be123c",
  seidel: "#1d4ed8",
  sor: "#15803d",
};

/* Keep printed logs readable — a 100 000-row history is not a PDF. */
const PRINT_ROWS = 120;
const HEAD_ROWS = 80;

function splitHistory(history) {
  if (history.length <= PRINT_ROWS) return { head: history, tail: [], omitted: 0 };
  return {
    head: history.slice(0, HEAD_ROWS),
    tail: history.slice(-(PRINT_ROWS - HEAD_ROWS)),
    omitted: history.length - PRINT_ROWS,
  };
}

/* 6 decimals, trailing zeros trimmed — keeps wide systems inside the page. */
function num(v) {
  if (!Number.isFinite(v)) return "—";
  const fixed = v.toFixed(6);
  return fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
}

function LogRow({ row, cols }) {
  return (
    <tr>
      <td>{row.k}</td>
      {cols.map((j) => (
        <td key={j}>{num(row.x[j])}</td>
      ))}
      <td>{fmtErr(row.err)}</td>
    </tr>
  );
}

/**
 * Standalone report rendered for window.print(). The browser's "Save as PDF"
 * produces the PDF file — no extra library, nothing uploaded.
 */
export default function PrintSheet({ data }) {
  const { result, label, savedAt } = data;
  const cols = result.A.map((_, j) => j);
  const logMethod =
    result.best && result.byMethod[result.best] ? result.best : result.methods[0];
  const logResult = result.byMethod[logMethod];
  const { head, tail, omitted } = splitHistory(logResult.history);
  const usesSor = result.methods.includes("sor");
  const chartSeries = result.methods.map((m) => ({
    name: METHOD_LABEL[m] + (m === "sor" ? ` (ω = ${result.omega})` : ""),
    color: PRINT_COLORS[m],
    errors: result.byMethod[m].errors,
  }));

  return (
    <article className="print-sheet">
      <header className="print-head">
        <div>
          <h1>AxSolver — iterative methods report</h1>
          <p className="print-muted">
            {label}
            {savedAt
              ? ` · saved ${formatStamp(savedAt)}`
              : ` · ${formatStamp(new Date().toISOString())}`}
          </p>
        </div>
        <p className="print-muted">A·x = b · Math 5</p>
      </header>

      <h2>system</h2>
      <table>
        <thead>
          <tr>
            <th>row</th>
            {cols.map((j) => (
              <th key={j}>a{j + 1}</th>
            ))}
            <th>b</th>
            <th>x⁽⁰⁾</th>
          </tr>
        </thead>
        <tbody>
          {result.A.map((row, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {row.map((v, j) => (
                <td key={j}>{num(v)}</td>
              ))}
              <td>{num(result.b[i])}</td>
              <td>{num(result.x0[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>parameters</h2>
      <table className="print-kv">
        <tbody>
          <tr>
            <th>methods</th>
            <td>{result.methods.map((m) => METHOD_LABEL[m]).join(", ")}</td>
          </tr>
          <tr>
            <th>tolerance ε</th>
            <td>{result.tol}</td>
          </tr>
          <tr>
            <th>max iterations</th>
            <td>{result.maxIter}</td>
          </tr>
          {usesSor && (
            <tr>
              <th>relaxation ω</th>
              <td>{result.omega}</td>
            </tr>
          )}
        </tbody>
      </table>

      <h2>solution</h2>
      <table>
        <thead>
          <tr>
            <th>method</th>
            <th>iterations</th>
            <th>status</th>
            <th>x*</th>
            <th>‖A·x* − b‖∞</th>
          </tr>
        </thead>
        <tbody>
          {result.methods.map((m) => {
            const r = result.byMethod[m];
            const residual = residualInf(result.A, result.b, r.finalX);
            return (
              <tr key={m}>
                <td>
                  {METHOD_LABEL[m]}
                  {m === "sor" ? ` (ω = ${result.omega})` : ""}
                </td>
                <td>{r.iterations}</td>
                <td className={r.converged ? "print-status-ok" : "print-status-bad"}>
                  {r.converged ? "converged" : r.diverged ? "diverged" : "no convergence"}
                </td>
                <td className="print-vector">({r.finalX.map(num).join(", ")})</td>
                <td>{residual === null ? "—" : residual.toExponential(3)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2>convergence · ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞</h2>
      <PrintChart series={chartSeries} tol={result.tol} />

      <h2>
        iteration log — {METHOD_LABEL[logMethod]}
        {logMethod === "sor" ? ` (ω = ${result.omega})` : ""}
      </h2>
      <table>
        <thead>
          <tr>
            <th>k</th>
            {cols.map((j) => (
              <th key={j}>x{j + 1}</th>
            ))}
            <th>error</th>
          </tr>
        </thead>
        <tbody>
          {head.map((row) => (
            <LogRow key={row.k} row={row} cols={cols} />
          ))}
          {omitted > 0 && (
            <tr>
              <td className="print-omitted" colSpan={cols.length + 2}>
                … {omitted.toLocaleString("en-US")} intermediate iterations omitted — the app keeps
                the full log …
              </td>
            </tr>
          )}
          {tail.map((row) => (
            <LogRow key={row.k} row={row} cols={cols} />
          ))}
        </tbody>
      </table>

      <p className="print-note">
        generated locally in the browser — nothing was uploaded. stopping criterion:
        ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞ &lt; ε.
      </p>
    </article>
  );
}
