import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { bounds, colourFor, displayName, ranked, svgPath } from '../three/indiaStates.js';
import { reducedMotion } from '../motion/motion.js';

const IndiaStates3D = lazy(() => import('../three/IndiaStates3D.jsx'));

/** If WebGL or the 3D chunk fails, the flat map stands in. */
class Boundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn('3D states map disabled:', err?.message); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** The same states, flat, in their colours: shown without WebGL and while the 3D view loads. */
function FlatMap({ states, active, onPick, onLeave }) {
  const vb = useMemo(() => {
    const b = bounds(states);
    const pad = 8;
    return `${(b.x0 * 100 - pad).toFixed(0)} ${(-b.y1 * 100 - pad).toFixed(0)} ${((b.x1 - b.x0) * 100 + 2 * pad).toFixed(0)} ${((b.y1 - b.y0) * 100 + 2 * pad).toFixed(0)}`;
  }, [states]);
  return (
    <svg className="states-flat" viewBox={vb} aria-hidden="true">
      {states.map((s) => (
        <path
          key={s.name}
          d={svgPath(s)}
          fill={colourFor(s.severePct30y)}
          className={active === s.name ? 'is-active' : ''}
          onPointerEnter={() => onPick(s.name)}
          onPointerLeave={() => onLeave(s.name)}
        />
      ))}
    </svg>
  );
}

let cache = null;
function loadStates() {
  cache ??= fetch('/india-states.json', { cache: 'force-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`states ${r.status}`))));
  return cache;
}

/**
 * The 3D map of false starts by state, with the ranked list beside it. `head` is the section's heading block,
 * set at the top of the list column.
 */
export default function StatesMap({ head, dark, webgl }) {
  const [data, setData] = useState(null);
  const [active, setActive] = useState(null);
  const [startToken, setStartToken] = useState(0);
  const [glFailed, setGlFailed] = useState(false);
  const stage = useRef(null);
  const still = reducedMotion();

  useEffect(() => {
    let alive = true;
    loadStates().then((d) => { if (alive) setData(d); }).catch((e) => console.warn(e.message));
    return () => { alive = false; };
  }, []);

  // The states rise once, the first time a third of the map is on screen.
  useEffect(() => {
    const el = stage.current;
    if (!el || !data) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setStartToken(Date.now()); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [data]);

  const states = data?.states ?? [];
  const top = useMemo(() => ranked(states).slice(0, 8), [states]);
  const pick = (name) => setActive(name);
  const leave = (name) => setActive((a) => (name == null || a === name ? null : a));
  const flat = <FlatMap states={states} active={active} onPick={pick} onLeave={leave} />;

  return (
    <div className="wrap grid states">
      <div className="span-5 states-text">
        {head}
        <ol className="rows states-list" aria-label="States with the most false starts">
          {top.map((s) => (
            <li key={s.name} className={active === s.name ? 'is-active' : ''}>
              <button
                type="button"
                className="states-row"
                aria-pressed={active === s.name}
                onPointerEnter={() => pick(s.name)}
                onPointerLeave={() => leave(s.name)}
                onFocus={() => pick(s.name)}
                onBlur={() => leave(s.name)}
              >
                <span className="rows__name">{displayName(s.name)}</span>
                <span className="states-bar" aria-hidden="true"><i style={{ width: `${(s.severePct30y / 40) * 100}%`, background: colourFor(s.severePct30y) }} /></span>
                <span className="rows__value reading">{s.severePct30y}%</span>
              </button>
            </li>
          ))}
          <li className="states-median">
            <span className="states-row">
              <span className="rows__name">India, median district</span>
              <span className="states-bar" aria-hidden="true"><i style={{ width: `${(9 / 40) * 100}%` }} /></span>
              <span className="rows__value reading">9%</span>
            </span>
          </li>
        </ol>
      </div>
      <div
        className="span-6 start-7 states-stage"
        ref={stage}
        role="img"
        aria-label={`Map of India's states raised by their share of false monsoon starts, 1996 to 2025. ${top.map((s) => `${displayName(s.name)} ${s.severePct30y}%`).join(', ')}.`}
      >
        {data && (webgl && !glFailed ? (
          <Boundary fallback={flat}>
            <Suspense fallback={flat}>
              <IndiaStates3D
                className="states-canvas"
                states={states}
                active={active}
                onPick={pick}
                onLeave={leave}
                still={still}
                dark={dark}
                startToken={startToken}
                onFail={() => setGlFailed(true)}
              />
            </Suspense>
          </Boundary>
        ) : flat)}
      </div>
    </div>
  );
}
