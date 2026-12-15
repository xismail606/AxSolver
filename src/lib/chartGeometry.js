/**
 * Log-scale geometry shared by the on-screen convergence chart and the print
 * (PDF) report, so both always draw the same curve with the same axes.
 *
 *   series : [{ errors: number[] }]   error per iteration (index 0 → k = 1)
 *   tol    : stopping tolerance ε (dashed reference line)
 *
 * Returns the clamping helper, the value→pixel maps and the tick lists.
 */
export function chartGeometry({ series, tol, width, height, padding }) {
  const W = width;
  const H = height;
  const P = padding;

  /* Errors can be 0 (exact solution) or huge (divergence) — keep the log axis
     finite and readable instead of letting one value blow up the scale. */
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

  return { W, H, P, innerW, innerH, clamp, X, Y, decades, xTicks, hasTol, xMax };
}
