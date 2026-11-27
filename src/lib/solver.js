/*
  Numerical engine — plain JavaScript port of the Math 5 desktop solver.

  Solves A·x = b with three classical fixed-point iterations:
    * Gauss-Jacobi
    * Gauss-Seidel
    * SOR (successive over-relaxation)

  All three share the SAME stopping criterion (infinity-norm error):
      || x^(k+1) - x^(k) ||_inf = max_i |x_i^(k+1) - x_i^(k)| < tolerance
*/

export const METHOD_LIST = ["jacobi", "seidel", "sor"];

export const METHOD_LABEL = {
  jacobi: "Gauss-Jacobi",
  seidel: "Gauss-Seidel",
  sor: "SOR",
};

/**
 * Run one iterative method.
 * @param {number[][]} A    system matrix (non-zero diagonal)
 * @param {number[]}   b    right-hand side
 * @param {number[]}   x0   initial guess
 * @param {string}     method  "jacobi" | "seidel" | "sor"
 * @param {number}     tol     stopping tolerance (inf-norm)
 * @param {number}     maxIter maximum sweeps (>= 1)
 * @param {number}     omega   relaxation factor (SOR only)
 */
export function solveIterative(A, b, x0, method, tol, maxIter, omega = 1.0) {
  const n = b.length;
  let xOld = x0.slice();
  let xNew = xOld.slice();
  const history = [{ k: 0, x: xOld.slice(), err: null }];
  const errors = [];
  let converged = false;
  let diverged = false;
  let kUsed = 0;

  for (let k = 1; k <= maxIter; k++) {
    // Seidel/SOR read freshly updated values (j < i) inside the same sweep.
    xNew = xOld.slice();
    for (let i = 0; i < n; i++) {
      let sigma = 0;
      for (let j = 0; j < n; j++) {
        if (method === "jacobi") {
          if (j !== i) sigma += A[i][j] * xOld[j];
        } else if (j < i) {
          sigma += A[i][j] * xNew[j];
        } else if (j > i) {
          sigma += A[i][j] * xOld[j];
        }
      }
      if (method === "sor") {
        xNew[i] = (1 - omega) * xOld[i] + (omega / A[i][i]) * (b[i] - sigma);
      } else {
        xNew[i] = (b[i] - sigma) / A[i][i];
      }
    }

    // || x_new - x_old ||_inf
    let err = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(xNew[i] - xOld[i]);
      if (d > err) err = d;
    }
    history.push({ k, x: xNew.slice(), err });
    errors.push(err);
    kUsed = k;

    if (!xNew.every(Number.isFinite) || err > 1e12) {
      diverged = true;
      break;
    }
    if (err < tol) {
      converged = true;
      break;
    }
    xOld = xNew;
  }

  let message;
  if (converged) {
    message = `Converged in ${kUsed} iterations (ε = ${tol.toExponential(1)}).`;
  } else if (diverged) {
    message = "Diverged — the iterates became unbounded.";
  } else {
    message = `Stopped: ${maxIter} iterations reached without meeting ε = ${tol.toExponential(1)}.`;
  }

  return {
    history,
    errors,
    finalX: xNew,
    iterations: kUsed,
    converged,
    diverged,
    message,
  };
}

/**
 * Off-diagonal absolute row sum.
 * @returns {number}
 */
function offSum(A, i) {
  let s = 0;
  for (let j = 0; j < A.length; j++) {
    if (j !== i) s += Math.abs(A[i][j]);
  }
  return s;
}

/**
 * @returns {{ strict: boolean, weak: boolean }} diagonal dominance of A
 */
export function dominanceFlags(A) {
  const n = A.length;
  let strict = true;
  let weak = true;
  for (let i = 0; i < n; i++) {
    const off = offSum(A, i);
    if (!(Math.abs(A[i][i]) > off)) strict = false;
    if (!(Math.abs(A[i][i]) >= off)) weak = false;
  }
  return { strict, weak };
}

/**
 * Search row permutations for one that removes every zero from the diagonal
 * and is (strictly/weakly) diagonally dominant. Exhaustive over all n!
 * permutations for n ≤ EXHAUSTIVE_MAX_N; larger systems use a greedy
 * assignment heuristic instead.
 *
 * @returns {{ perm: number[]|null, kind: "strict"|"weak"|"nonzero"|null }}
 *   perm[i] = source row of the new row i (null → no usable diagonal).
 */
export function findDominantPermutation(A) {
  const n = A.length;
  if (n > EXHAUSTIVE_MAX_N) return greedyDominantPermutation(A);
  const idx = Array.from({ length: n }, (_, i) => i);
  let best = { score: -1, perm: null, kind: null };

  for (const perm of permutations(idx)) {
    // unusable if any new diagonal element would be zero
    let usable = true;
    for (let i = 0; i < n; i++) {
      if (A[perm[i]][i] === 0) {
        usable = false;
        break;
      }
    }
    if (!usable) continue;

    if (best.score < 0) best = { score: 0, perm, kind: "nonzero" };

    let strict = true;
    let weak = true;
    for (let i = 0; i < n; i++) {
      let off = 0;
      for (let j = 0; j < n; j++) {
        if (j !== i) off += Math.abs(A[perm[i]][j]);
      }
      if (!(Math.abs(A[perm[i]][i]) > off)) strict = false;
      if (!(Math.abs(A[perm[i]][i]) >= off)) weak = false;
    }
    if (strict) return { perm, kind: "strict" };
    if (weak && best.score < 1) best = { score: 1, perm, kind: "weak" };
  }
  return { perm: best.perm, kind: best.kind };
}

/* Exhaustive permutation search is factorial — cap it and fall back to a
   greedy assignment for larger systems. */
const EXHAUSTIVE_MAX_N = 8;

/**
 * O(n²) fallback for large n: for each diagonal position pick the unused row
 * with the best dominance margin at that spot (|candidate diagonal| minus the
 * rest of the row), matching the exhaustive search's strict/weak semantics.
 */
function greedyDominantPermutation(A) {
  const rowSum = (row) => row.reduce((s, v) => s + Math.abs(v), 0);
  const n = A.length;
  const used = Array(n).fill(false);
  const perm = Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let bestR = -1;
    let bestScore = -Infinity;
    for (let r = 0; r < n; r++) {
      if (used[r]) continue;
      // margin if row r sat on the diagonal at position i
      const score = 2 * Math.abs(A[r][i]) - rowSum(A[r]);
      if (score > bestScore) {
        bestScore = score;
        bestR = r;
      }
    }
    if (A[bestR][i] === 0) return { perm: null, kind: null };
    used[bestR] = true;
    perm[i] = bestR;
  }
  let strict = true;
  let weak = true;
  for (let i = 0; i < n; i++) {
    const off = rowSum(A[perm[i]]) - Math.abs(A[perm[i]][i]);
    if (!(Math.abs(A[perm[i]][i]) > off)) strict = false;
    if (!(Math.abs(A[perm[i]][i]) >= off)) weak = false;
  }
  return { perm, kind: strict ? "strict" : weak ? "weak" : "nonzero" };
}

/** All permutations of an index array (Lehmer order — order is irrelevant). */
function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const p of permutations(rest)) out.push([arr[i], ...p]);
  }
  return out;
}

/** Infinity-norm of the residual A·x − b (guard against non-finite values). */
export function residualInf(A, b, x) {
  if (!x.every(Number.isFinite)) return null;
  let r = 0;
  for (let i = 0; i < b.length; i++) {
    let s = 0;
    for (let j = 0; j < b.length; j++) s += A[i][j] * x[j];
    r = Math.max(r, Math.abs(s - b[i]));
  }
  return r;
}

/** Format helpers shared by the table and the console. */
export const fmt6 = (v) => v.toFixed(6);
export const fmtErr = (e) => (e === null || e === undefined ? "—" : e.toExponential(6));
