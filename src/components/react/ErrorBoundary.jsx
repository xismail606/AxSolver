import { Component } from "react";

/**
 * Last-resort guard for a React island. An uncaught render error (e.g. a page
 * translator or browser extension mutating the DOM while React hydrates) would
 * otherwise empty the whole island — the solver just vanishes from the page.
 * Instead, show a visible fallback the user can recover from.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[AxSolver] island render error:", error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-[18px] border border-error/40 bg-error/10 px-6 py-8 text-center"
      >
        <p className="font-mono text-[13px] leading-relaxed text-error">
          the solver hit an unexpected client error and stopped rendering.
          <br />
          <span className="text-code-faint">
            {String(this.state.error?.message || this.state.error)}
          </span>
          <br />
          <span className="text-code-faint">
            if this keeps happening, try disabling page translation for this site.
          </span>
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            className="btn-white btn-sm"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
          <button type="button" className="btn-dark btn-sm" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
