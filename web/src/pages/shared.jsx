import { Component, Suspense, lazy, useEffect, useState } from 'react';

/** If the 3D code or the graphics driver fails, show the still picture instead of a blank box. */
class ThreeBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn('3D view disabled:', err?.message); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// three.js, fiber and drei load in their own chunk, after the page text is on screen.
const stage = () => import('../three/Stage.jsx');
const GlobeCanvas = lazy(() => stage().then((m) => ({ default: m.GlobeCanvas })));
const ModelView = lazy(() => stage().then((m) => ({ default: m.ModelView })));
export const Port3D = lazy(() => stage().then((m) => ({ default: m.Port3D })));
export const PhoneCanvas = lazy(() => stage().then((m) => ({ default: m.PhoneCanvas })));

export function useWebGL() {
  const [ok, setOk] = useState(true);
  useEffect(() => {
    try {
      const c = document.createElement('canvas');
      setOk(Boolean(c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      setOk(false);
    }
  }, []);
  return ok;
}

const MODELS = {
  phone: { url: '/models/phone.glb', scale: 1.6, tilt: [0.1, -0.3, 0.04] },
  drop: { url: '/models/raindrop.glb', scale: 1.15, tilt: [0, 0, 0] },
  satellite: { url: '/models/satellite.glb', scale: 1.05, tilt: [0.35, 0.6, 0.15] },
  gauge: { url: '/models/raingauge.glb', scale: 1.15, tilt: [0.15, 0.3, 0], y: -0.7 },
};

export function Model3D({ name, dark, webgl, className, progress }) {
  const m = MODELS[name];
  if (!webgl) return <div className={`${className} model-still`} aria-hidden="true" />;
  const still = <div className={`${className} model-still`} aria-hidden="true" />;
  return (
    <ThreeBoundary fallback={still}>
      <Suspense fallback={<div className={className} aria-hidden="true" />}>
        <ModelView className={className} url={m.url} scale={m.scale} tilt={m.tilt} y={m.y} dark={dark} progress={progress} />
      </Suspense>
    </ThreeBoundary>
  );
}

/** The Earth, flown from orbit to Chital by `progress` (.value runs 0 to 1 with the scroll). */
export function Globe3D({ dark, space, webgl, progress }) {
  if (!webgl) return <div className="globe-still" />;
  return (
    <ThreeBoundary fallback={<div className="globe-still" />}>
      <Suspense fallback={<div className="globe-still" />}>
        <GlobeCanvas className="globe-view" dark={dark} space={space} progress={progress} />
      </Suspense>
    </ThreeBoundary>
  );
}
