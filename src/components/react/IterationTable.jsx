import { fmt6, fmtErr } from "../../lib/solver.js";

const SUB_DIGITS = "₀₁₂₃₄₅₆₇₈₉";

/* 7…10 have no single subscript glyph — build them digit by digit (x₁₀). */
const subscript = (value) =>
  String(value)
    .split("")
    .map((digit) => SUB_DIGITS[Number(digit)] ?? digit)
    .join("");

/**
 * Step-by-step iteration table: k, x₁ … xₙ (6 decimals) and the ∞-norm error.
 * Sticky header, striped rows, both scrollbars — like the desktop version.
 */
export default function IterationTable({ history, n }) {
  const cols = Array.from({ length: n }, (_, j) => j);
  return (
    <div className="overflow-hidden rounded-[18px] border border-white/[0.07] bg-code shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.025] px-[18px] py-[13px]">
        <span className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          iterations.log
        </span>
        <span className="font-mono text-[11px] text-code-faint">
          error = ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞
        </span>
      </div>
      <div className="max-h-[340px] overflow-auto">
        <table className="w-full min-w-[560px] border-collapse text-right font-mono text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-surface-2/95 backdrop-blur">
            <tr className="text-code-faint">
              <th className="border-b border-white/[0.07] px-4 py-2.5 text-center font-medium">
                k
              </th>
              {cols.map((j) => (
                <th
                  key={j}
                  className="border-b border-white/[0.07] px-4 py-2.5 font-medium"
                >
                  x{subscript(j + 1)}
                </th>
              ))}
              <th className="border-b border-white/[0.07] px-4 py-2.5 font-medium">
                Error (‖·‖∞)
              </th>
            </tr>
          </thead>
          <tbody>
            {history.map((row, idx) => (
              <tr
                key={row.k}
                className={idx % 2 === 0 ? "bg-white/[0.025]" : "bg-transparent"}
              >
                <td className="px-4 py-1.5 text-center text-code-faint">{row.k}</td>
                {row.x.map((v, j) => (
                  <td key={j} className="px-4 py-1.5 text-code-ink">
                    {fmt6(v)}
                  </td>
                ))}
                <td
                  className={`px-4 py-1.5 ${
                    row.err !== null && row.err < Infinity
                      ? "text-code-secondary"
                      : "text-code-faint"
                  }`}
                >
                  {fmtErr(row.err)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
