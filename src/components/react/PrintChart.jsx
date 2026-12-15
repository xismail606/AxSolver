import { chartGeometry } from "../../lib/chartGeometry.js";

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/**
 * Light-theme copy of the convergence chart for the print/PDF report. Same
 * geometry as the on-screen chart (see chartGeometry), but printed colours and
 * a smaller canvas so the report stays readable on a page.
 */
export default function PrintChart({ series, tol }) {
  const { W, H, P, innerW, innerH, X, Y, decades, xTicks, hasTol } = chartGeometry({
    series,
    tol,
    width: 760,
    height: 236,
    padding: { l: 54, r: 16, t: 14, b: 36 },
  });

  return (
    <div className="print-chart">
      <div className="print-legend">
        {series.map((s) => (
          <span key={s.name}>
            <svg width="16" height="4" aria-hidden="true">
              <line x1="0" y1="2" x2="16" y2="2" stroke={s.color} strokeWidth="2.4" />
            </svg>
            {s.name}
          </span>
        ))}
        <span className="print-legend-scale">log scale · ε = {tol}</span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="convergence history, log scale">
        {/* decade gridlines */}
        {decades.map((d) => (
          <g key={d}>
            <line
              x1={P.l}
              x2={W - P.r}
              y1={Y(10 ** d)}
              y2={Y(10 ** d)}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text
              x={P.l - 8}
              y={Y(10 ** d) + 3}
              textAnchor="end"
              fontFamily={MONO}
              fontSize="9"
              fill="#475569"
            >
              10<tspan baselineShift="super" fontSize="6.5">{d}</tspan>
            </text>
          </g>
        ))}

        {/* x ticks */}
        {xTicks.map((k) => (
          <g key={k}>
            <line
              x1={X(k)}
              x2={X(k)}
              y1={H - P.b}
              y2={H - P.b + 4}
              stroke="#94a3b8"
            />
            <text
              x={X(k)}
              y={H - P.b + 14}
              textAnchor="middle"
              fontFamily={MONO}
              fontSize="9"
              fill="#475569"
            >
              {k}
            </text>
          </g>
        ))}

        {/* tolerance reference line */}
        {hasTol && (
          <line
            x1={P.l}
            x2={W - P.r}
            y1={Y(tol)}
            y2={Y(tol)}
            stroke="#94a3b8"
            strokeWidth="1.2"
            strokeDasharray="5 4"
          />
        )}

        {/* curves */}
        {series.map((s) => (
          <g key={s.name}>
            <polyline
              points={s.errors.map((e, i) => `${X(i + 1)},${Y(e)}`).join(" ")}
              fill="none"
              stroke={s.color}
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {s.errors.map((e, i) => (
              <circle key={i} cx={X(i + 1)} cy={Y(e)} r="2" fill={s.color} />
            ))}
          </g>
        ))}

        {/* axis captions */}
        <text
          x={P.l + innerW / 2}
          y={H - 4}
          textAnchor="middle"
          fontFamily={MONO}
          fontSize="9"
          fill="#475569"
        >
          iteration k
        </text>
        <text
          x={13}
          y={P.t + innerH / 2}
          textAnchor="middle"
          transform={`rotate(-90 13 ${P.t + innerH / 2})`}
          fontFamily={MONO}
          fontSize="9"
          fill="#475569"
        >
          error ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞
        </text>
      </svg>
    </div>
  );
}
