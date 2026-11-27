/**
 * Convergence chart — hand-rolled responsive SVG (no chart library).
 * Log-scale error vs. iteration, decade gridlines, dashed tolerance line.
 *
 * props:
 *   series : [{ name, color, errors: number[] }]
 *   tol    : tolerance ε (dashed reference line)
 */
export default function ConvergenceChart({ series, tol }) {
  const W = 860;
  const H = 340;
  const P = { l: 66, r: 26, t: 30, b: 48 };

  if (!series || series.length === 0 || series.every((s) => s.errors.length === 0)) {
    return (
      <div
        id="chart"
        className="grid h-[300px] place-items-center rounded-[18px] border border-white/[0.07] bg-code font-mono text-[13px] text-code-faint"
      >
        $ solve a system to plot the convergence history
        <span className="caret ml-2" />
      </div>
    );
  }

  const floor = Math.max(tol * 1e-6, 1e-16);
  const clamp = (e) =>
    !Number.isFinite(e) ? 1e12 : Math.min(Math.max(e, floor), 1e12);

  let lo = Infinity;
  let hi = -Infinity;
  let xMax = 1;
  for (const s of series) {
    s.errors.forEach((e, i) => {
      const v = Math.log10(clamp(e));
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      xMax = Math.max(xMax, i + 1);
    });
  }
  const lt = Math.log10(clamp(tol));
  lo = Math.min(lo, lt);
  hi = Math.max(hi, lt);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = -4;
    hi = 1;
  }
  const padY = (hi - lo) * 0.1 + 0.05;
  lo -= padY;
  hi += padY;

  const innerW = W - P.l - P.r;
  const innerH = H - P.t - P.b;
  const X = (k) => P.l + (xMax <= 1 ? innerW / 2 : ((k - 1) / (xMax - 1)) * innerW);
  const Y = (v) => P.t + (1 - (Math.log10(clamp(v)) - lo) / (hi - lo)) * innerH;

  // horizontal decade gridlines
  const decades = [];
  for (let d = Math.ceil(lo); d <= Math.floor(hi); d++) decades.push(d);

  // x ticks: keep ~8 integers
  const step = Math.max(1, Math.ceil(xMax / 8));
  const xTicks = [];
  for (let k = 1; k <= xMax; k += step) xTicks.push(k);

  const hasTol = lt >= lo && lt <= hi;

  return (
    <div
      id="chart"
      className="overflow-hidden rounded-[18px] border border-white/[0.07] bg-code shadow-[0_30px_80px_rgba(0,0,0,0.55)]"
    >
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.025] px-[18px] py-[13px]">
        <span className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          convergence.log
        </span>
        <span className="font-mono text-[11px] text-code-faint">log scale</span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img">
        {/* grid */}
        {decades.map((d) => (
          <g key={d}>
            <line
              x1={P.l}
              x2={W - P.r}
              y1={Y(10 ** d)}
              y2={Y(10 ** d)}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
            <text
              x={P.l - 10}
              y={Y(10 ** d) + 3.5}
              textAnchor="end"
              fontFamily="Geist Mono, monospace"
              fontSize="10"
              fill="#a3adba"
            >
              10<tspan baselineShift="super" fontSize="7">{d}</tspan>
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
              y2={H - P.b + 5}
              stroke="rgba(255,255,255,0.25)"
            />
            <text
              x={X(k)}
              y={H - P.b + 18}
              textAnchor="middle"
              fontFamily="Geist Mono, monospace"
              fontSize="10.5"
              fill="#a3adba"
            >
              {k}
            </text>
          </g>
        ))}

        {/* tolerance reference line */}
        {hasTol && (
          <g>
            <line
              x1={P.l}
              x2={W - P.r}
              y1={Y(tol)}
              y2={Y(tol)}
              stroke="#a3adba"
              strokeWidth="1.2"
              strokeDasharray="6 5"
              opacity="0.85"
            />
            <text
              x={W - P.r - 6}
              y={Y(tol) - 6}
              textAnchor="end"
              fontFamily="Geist Mono, monospace"
              fontSize="10"
              fill="#a3adba"
            >
              tolerance ε = {tol}
            </text>
          </g>
        )}

        {/* series */}
        {series.map((s) => {
          const pts = s.errors.map((e, i) => `${X(i + 1)},${Y(e)}`).join(" ");
          return (
            <g key={s.name}>
              <polyline
                points={pts}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.errors.map((e, i) => (
                <circle key={i} cx={X(i + 1)} cy={Y(e)} r="3" fill={s.color} />
              ))}
            </g>
          );
        })}

        {/* axis captions */}
        <text
          x={P.l + innerW / 2}
          y={H - 8}
          textAnchor="middle"
          fontFamily="Geist Mono, monospace"
          fontSize="10.5"
          fill="#a3adba"
        >
          iteration k
        </text>
        <text
          x={16}
          y={P.t + innerH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${P.t + innerH / 2})`}
          fontFamily="Geist Mono, monospace"
          fontSize="10.5"
          fill="#a3adba"
        >
          ‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞
        </text>

        {/* legend */}
        <g>
          <rect
            x={W - P.r - 190}
            y={P.t - 16}
            width="184"
            height={12 + series.length * 18}
            rx="8"
            fill="rgba(16,18,22,0.85)"
            stroke="rgba(255,255,255,0.1)"
          />
          {series.map((s, i) => (
            <g key={s.name}>
              <rect
                x={W - P.r - 178}
                y={P.t - 8 + i * 18}
                width="18"
                height="3"
                rx="1.5"
                fill={s.color}
              />
              <text
                x={W - P.r - 154}
                y={P.t - 3 + i * 18}
                fontFamily="Geist Mono, monospace"
                fontSize="10.5"
                fill="#e4e8ee"
              >
                {s.name}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
