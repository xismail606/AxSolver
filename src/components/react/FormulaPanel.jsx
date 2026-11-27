import katex from "katex";
import "katex/dist/katex.min.css";

/** Update rules — exactly the ones implemented by the engine. */
const TEX = {
  jacobi: String.raw`x_i^{(k+1)} \;=\; \dfrac{1}{a_{ii}}\left(\, b_i \;-\; \sum_{j \neq i} a_{ij}\, x_j^{(k)} \right)`,
  seidel: String.raw`x_i^{(k+1)} \;=\; \dfrac{1}{a_{ii}}\left(\, b_i \;-\; \sum_{j<i} a_{ij}\, x_j^{(k+1)} \;-\; \sum_{j>i} a_{ij}\, x_j^{(k)} \right)`,
  sor: String.raw`x_i^{(k+1)} \;=\; (1-\omega)\, x_i^{(k)} \;+\; \dfrac{\omega}{a_{ii}}\left(\, b_i \;-\; \sum_{j<i} a_{ij}\, x_j^{(k+1)} \;-\; \sum_{j>i} a_{ij}\, x_j^{(k)} \right)`,
};

const CRITERION = String.raw`\text{stop when: }\;\;
  \lVert x^{(k+1)}-x^{(k)} \rVert_\infty
  \;=\; \max_i \left| x_i^{(k+1)} - x_i^{(k)} \right| \;<\; \varepsilon`;

const LABEL = { jacobi: "Gauss-Jacobi", seidel: "Gauss-Seidel", sor: "SOR" };

const render = (tex) =>
  katex.renderToString(tex, { throwOnError: false, displayMode: true });

/**
 * Formula card. Shows the update rule of the selected method (all three in
 * compare mode) plus the shared ∞-norm stopping criterion.
 */
export default function FormulaPanel({ method }) {
  const compare = method === "compare";
  const shown = compare ? ["jacobi", "seidel", "sor"] : [method];

  return (
    <section
      id="formulas"
      className="terminal-glow rounded-[18px] border border-white/[0.07] bg-code px-6 py-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-mono text-[12px] uppercase tracking-[0.14em] text-code-faint">
          update rule{shown.length > 1 ? "s" : ""}
        </h3>
        {shown.length === 1 && (
          <span className="font-mono text-[12px] text-primary">{LABEL[method]}</span>
        )}
      </div>

      <div className="formula-box">
        {shown.map((m, idx) => (
          <div key={m} className={shown.length > 1 ? "katex-secondary" : ""}>
          <div
            /* relative keeps KaTeX's absolutely-positioned MathML (screen-reader
               copy) inside this scroll container — otherwise it escapes the clip
               and widens the whole page on narrow screens. */
            className="relative overflow-x-auto text-code-ink"
            dir="ltr"
            dangerouslySetInnerHTML={{ __html: render(TEX[m]) }}
          />
            {compare && (
              <div className="mb-2 font-mono text-[11px] text-code-faint">
                — {LABEL[m]}
              </div>
            )}
          </div>
        ))}
        <div
          className="relative mt-3 overflow-x-auto border-t border-white/[0.07] pt-3 text-code-secondary"
          dir="ltr"
          dangerouslySetInnerHTML={{
            __html: render(CRITERION).replace(
              /class="katex-display"/,
              'class="katex-display" style="margin:0"'
            ),
          }}
        />
      </div>
    </section>
  );
}
