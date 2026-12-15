import ErrorBoundary from "./ErrorBoundary";
import SolverApp from "./SolverApp";

/**
 * Page-level island. The boundary lives ABOVE SolverApp on purpose: an error
 * thrown inside SolverApp's own render cannot be caught by a boundary that
 * SolverApp renders itself, and React would unmount the whole island —
 * leaving the page with a hole between the hero and the footer.
 */
export default function SolverIsland() {
  return (
    <ErrorBoundary>
      <SolverApp />
    </ErrorBoundary>
  );
}
