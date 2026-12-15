import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Sigma } from "lucide-react";

/* Scroll state — same behaviour as the reference site's navbar. */
function useScrolledState() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frameId = 0;
    const updateState = () => {
      if (frameId) return;
      frameId = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 40);
        frameId = 0;
      });
    };
    updateState();
    window.addEventListener("scroll", updateState, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateState);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  return scrolled;
}

function useJumpMenu(open, closeMenu, navRef, menuRef, toggleRef) {
  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!navRef.current?.contains(event.target)) closeMenu();
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      closeMenu();
      toggleRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, closeMenu, navRef, menuRef, toggleRef]);
}

function Brand() {
  return (
    <a href="#top" className="nav-brand" aria-label="AxSolver home">
      <span className="nav-brand-mark" aria-hidden="true">
        <Sigma size={18} strokeWidth={2.2} />
      </span>
      <span className="nav-brand-name">AxSolver</span>
      <span className="nav-brand-tag">MATH 5</span>
    </a>
  );
}

function GithubLink() {
  return (
    <a
      href="https://github.com/xismail606/AxSolver"
      target="_blank"
      rel="noopener noreferrer"
      className="nav-github-link"
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M12 .297a12 12 0 0 0-3.79 23.385c.6.111.82-.261.82-.577v-2.234c-3.338.726-4.043-1.416-4.043-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.729.083-.729 1.205.085 1.84 1.237 1.84 1.237 1.07 1.833 2.807 1.304 3.492.997.108-.775.418-1.304.762-1.604-2.665-.303-5.467-1.334-5.467-5.931 0-1.31.468-2.381 1.236-3.221-.124-.303-.536-1.523.117-3.176 0 0 1.008-.323 3.301 1.23a11.49 11.49 0 0 1 6.01 0c2.291-1.553 3.297-1.23 3.297-1.23.655 1.653.243 2.873.12 3.176.77.84 1.235 1.911 1.235 3.221 0 4.61-2.807 5.625-5.479 5.921.43.372.814 1.102.814 2.222v3.293c0 .319.216.694.825.576A12.001 12.001 0 0 0 12 .297Z" />
      </svg>
      <span>GitHub</span>
    </a>
  );
}

function SolveSplit({ open, toggleRef, onToggle }) {
  return (
    <div className="nav-download-split">
      <button
        ref={toggleRef}
        type="button"
        className="nav-download-toggle"
        aria-label="Jump to section"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="jump-menu"
        onClick={onToggle}
      >
        <ChevronDown size={17} aria-hidden="true" />
      </button>
    </div>
  );
}

function JumpMenu({ menuRef, closeMenu, open }) {
  return (
    <nav
      id="jump-menu"
      ref={menuRef}
      hidden={!open}
      className="nav-download-menu"
      aria-label="Jump to section"
    >
      <a href="#formulas" onClick={closeMenu} className="nav-download-option">
        <span>Formulas</span>
        <small>update rules + ε-criterion</small>
      </a>
      <a href="#iterations" onClick={closeMenu} className="nav-download-option">
        <span>Iterations table</span>
        <small>step-by-step log</small>
      </a>
      <a href="#chart" onClick={closeMenu} className="nav-download-option">
        <span>Convergence chart</span>
        <small>log-scale error plot</small>
      </a>
      <a href="#saved" onClick={closeMenu} className="nav-download-option">
        <span>Saved solutions</span>
        <small>kept in this browser</small>
      </a>
    </nav>
  );
}

export default function Navbar() {
  const scrolled = useScrolledState();
  const [open, setOpen] = useState(false);
  const navRef = useRef(null);
  const menuRef = useRef(null);
  const toggleRef = useRef(null);
  const closeMenu = useCallback(() => setOpen(false), []);
  useJumpMenu(open, closeMenu, navRef, menuRef, toggleRef);

  const navClass = `site-nav${scrolled ? " is-scrolled" : " is-at-top"}`;
  return (
    /* translate="no" — see SolverApp: translators corrupting React's DOM can
       blank an island mid-hydration. */
    <header ref={navRef} className={navClass} translate="no">
      <div className="nav-inner">
        <Brand />
        <div className="nav-right">
          <div className="nav-top-actions">
            <GithubLink />
            <SolveSplit open={open} toggleRef={toggleRef} onToggle={() => setOpen((o) => !o)} />
          </div>
        </div>
      </div>
      <JumpMenu menuRef={menuRef} closeMenu={closeMenu} open={open} />
    </header>
  );
}
