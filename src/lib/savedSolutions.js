/*
  Saved-solution library — browser localStorage only.

  Each entry keeps the raw input cells plus the parameters, so a saved system
  can be restored exactly and re-solved deterministically when it is opened.
  Nothing is uploaded: clearing the browser's site data deletes the library.
*/

export const STORAGE_KEY = "axsolver.saved.v1";
export const MAX_SAVED = 30;

const METHODS = new Set(["jacobi", "seidel", "sor", "compare"]);
const RUN_METHODS = new Set(["jacobi", "seidel", "sor"]);
const MIN_N = 2;
const MAX_N = 10;

/** ISO timestamp → "26 Dec 2026, 14:05" ("" when unparsable). */
export function formatStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const asText = (v) => {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
};

const isNumericText = (v) => v.trim() !== "" && Number.isFinite(Number(v));

/* Shape-check a cells object, coercing every entry to a string. */
function asGrid(cells, n) {
  if (!cells || typeof cells !== "object") return null;
  const { A, b, x0 } = cells;
  if (!Array.isArray(A) || A.length !== n) return null;
  if (!Array.isArray(b) || b.length !== n) return null;
  if (!Array.isArray(x0) || x0.length !== n) return null;

  const outA = [];
  for (const row of A) {
    if (!Array.isArray(row) || row.length !== n) return null;
    const rowCells = row.map(asText);
    if (rowCells.includes(null) || !rowCells.every(isNumericText)) return null;
    outA.push(rowCells);
  }
  const outB = b.map(asText);
  const outX = x0.map(asText);
  if (outB.includes(null) || outX.includes(null)) return null;
  if (!outB.every(isNumericText) || !outX.every(isNumericText)) return null;
  return { A: outA, b: outB, x0: outX };
}

function summarize(result) {
  return {
    methods: result.methods.map((m) => {
      const r = result.byMethod[m];
      return {
        method: m,
        iterations: r.iterations,
        converged: Boolean(r.converged),
        diverged: Boolean(r.diverged),
      };
    }),
    best: result.best ?? null,
  };
}

/**
 * Snapshot of one finished solve, ready to be stored.
 * @param {{ n:number, cells:{A:string[][], b:string[], x0:string[]},
 *           method:string, tol:string, maxIter:string, omega:string,
 *           result:object }} input
 */
export function buildEntry({ n, cells, method, tol, maxIter, omega, result }) {
  return {
    v: 1,
    id: makeId(),
    savedAt: new Date().toISOString(),
    n,
    method,
    tol: String(tol),
    maxIter: String(maxIter),
    omega: String(omega),
    cells: {
      A: cells.A.map((row) => row.map((v) => String(v).trim())),
      b: cells.b.map((v) => String(v).trim()),
      x0: cells.x0.map((v) => String(v).trim()),
    },
    summary: summarize(result),
  };
}

/** Identity of the inputs — saving the same system twice updates it in place. */
export function entrySignature(entry) {
  return JSON.stringify([
    entry.n,
    entry.method,
    entry.tol,
    entry.maxIter,
    entry.omega,
    entry.cells.A,
    entry.cells.b,
    entry.cells.x0,
  ]);
}

function normalizeSummary(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.methods)) return null;
  const methods = [];
  for (const item of raw.methods) {
    if (!item || !RUN_METHODS.has(item.method)) return null;
    const iterations = Number(item.iterations);
    if (!Number.isFinite(iterations)) return null;
    methods.push({
      method: item.method,
      iterations,
      converged: Boolean(item.converged),
      diverged: Boolean(item.diverged),
    });
  }
  if (methods.length === 0) return null;
  return { methods, best: RUN_METHODS.has(raw.best) ? raw.best : null };
}

/* Accept only entries that can actually be restored; drop anything else. */
function normalizeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const n = raw.n;
  if (!Number.isInteger(n) || n < MIN_N || n > MAX_N) return null;
  if (!METHODS.has(raw.method)) return null;
  const cells = asGrid(raw.cells, n);
  if (!cells) return null;
  const tol = asText(raw.tol);
  const maxIter = asText(raw.maxIter);
  const omega = asText(raw.omega);
  if (tol === null || maxIter === null || omega === null) return null;
  if (![tol, maxIter, omega].every(isNumericText)) return null;
  return {
    v: 1,
    id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : new Date(0).toISOString(),
    n,
    method: raw.method,
    tol,
    maxIter,
    omega,
    cells,
    summary: normalizeSummary(raw.summary),
  };
}

function storage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null; // blocked by browser settings / private mode
  }
}

/** Read the library, skipping corrupted or unusable entries. */
export function readSaved() {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries = [];
    for (const item of parsed) {
      const entry = normalizeEntry(item);
      if (entry) entries.push(entry);
    }
    return entries.slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}

function writeSaved(list) {
  const store = storage();
  if (!store) return { ok: false, reason: "unavailable" };
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED)));
    return { ok: true };
  } catch (err) {
    const quota =
      err &&
      (err.name === "QuotaExceededError" || err.name === "NS_ERROR_DOM_QUOTA_REACHED");
    return { ok: false, reason: quota ? "quota" : "unavailable" };
  }
}

/**
 * Put an entry at the top of the library. Re-saving identical inputs replaces
 * the old copy instead of piling up duplicates.
 * @returns {{ ok:boolean, reason?:string, list:object[] }}
 */
export function saveEntry(entry) {
  const list = readSaved();
  const signature = entrySignature(entry);
  const next = [entry, ...list.filter((e) => entrySignature(e) !== signature)].slice(
    0,
    MAX_SAVED
  );
  const written = writeSaved(next);
  return written.ok ? { ok: true, list: next } : { ok: false, reason: written.reason, list };
}

/** @returns {{ ok:boolean, list:object[] }} */
export function removeEntry(id) {
  const list = readSaved().filter((e) => e.id !== id);
  const written = writeSaved(list);
  return written.ok ? { ok: true, list } : { ok: false, reason: written.reason, list };
}

/** @returns {{ ok:boolean, list:object[] }} */
export function clearSaved() {
  const written = writeSaved([]);
  return written.ok ? { ok: true, list: [] } : { ok: false, reason: written.reason, list: readSaved() };
}
