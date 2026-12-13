// India's 36 states and union territories as blocks that rise out of the map, each as tall as the share of its
// monsoons that start falsely. They rise once, south to north, when the section comes on screen; the state
// under the pointer (or picked in the list beside the map) lifts further and shows its name and number.
// One canvas, rendered on demand: nothing draws while nothing moves.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { project, heightFor, colourFor, bounds, displayName } from './indiaStates.js';

const RISE = 1.1; // seconds one state takes to rise
const SPREAD = 1.3; // seconds between the southern tip and the far north starting
const LIFT = 0.14; // how far a picked state comes out of the map
const FLAT = 0.02; // the slab every state starts as

const ease = (t) => 1 - (1 - t) ** 3;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function shapesOf(state) {
  return state.geometry.coordinates.map((poly) => {
    const [outer, ...holes] = poly;
    const shape = new THREE.Shape(outer.map((p) => new THREE.Vector2(...project(p))));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...project(p)))));
    return shape;
  });
}

function outlineOf(state) {
  const pts = [];
  for (const poly of state.geometry.coordinates) {
    const ring = poly[0].map(project);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      pts.push(a[0], a[1], 1.001, b[0], b[1], 1.001);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

/** Frames the whole map whatever the canvas's shape, looking down at it from the south. */
function Rig({ box }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = size.width / Math.max(1, size.height);
    const fitH = (h * 0.92) / (2 * Math.tan(fov / 2));
    const fitW = (w * 1.02) / (2 * Math.tan(fov / 2) * aspect);
    const d = Math.max(fitH, fitW) * 1.08;
    const tilt = 0.56; // radians from straight down
    const cy = (box.y0 + box.y1) / 2;
    camera.position.set((box.x0 + box.x1) / 2, cy - Math.sin(tilt) * d, Math.cos(tilt) * d);
    camera.lookAt((box.x0 + box.x1) / 2, cy + 0.08, 0.15);
    camera.updateProjectionMatrix();
  }, [camera, size, box]);
  return null;
}

const at = new THREE.Vector3();

function State({ state, delay, start, still, active, dimmed, dark, onPick, onLeave, tag }) {
  const { camera, size, invalidate: redraw } = useThree();
  const group = useRef(null);
  const mat = useRef(null);
  const geo = useMemo(
    () =>
      new THREE.ExtrudeGeometry(shapesOf(state), {
        depth: 1,
        bevelEnabled: false,
        curveSegments: 1,
      }),
    [state],
  );
  const lines = useMemo(() => outlineOf(state), [state]);
  useEffect(
    () => () => {
      geo.dispose();
      lines.dispose();
    },
    [geo, lines],
  );
  const height = heightFor(state.severePct30y);
  const base = useMemo(() => new THREE.Color(colourFor(state.severePct30y)), [state.severePct30y]);
  const lit = useMemo(() => base.clone().lerp(new THREE.Color('#ffffff'), 0.18), [base]);
  const shade = useMemo(() => base.clone().lerp(new THREE.Color(dark ? '#0d0f12' : '#eef0f3'), 0.45), [base, dark]);
  const centre = useMemo(() => {
    const b = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
    return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2];
  }, [geo]);

  useEffect(() => {
    redraw();
  }, [active, dimmed, redraw]);

  useFrame(({ clock, invalidate }) => {
    const g = group.current;
    if (!g) return;
    const t = still ? 1 : start.current == null ? 0 : ease(clamp01((clock.elapsedTime - start.current - delay) / RISE));
    const zTarget = active ? LIFT : 0;
    g.scale.z = Math.max(FLAT, height * t); // the map lies flat until its states rise out of it
    g.position.z += (zTarget - g.position.z) * (still ? 1 : 0.18);
    const want = active ? lit : dimmed ? shade : base;
    mat.current.color.lerp(want, still ? 1 : 0.2);
    const settling = Math.abs(zTarget - g.position.z) > 0.0005 || !mat.current.color.equals(want);
    if (active && tag.current) {
      // the tag is plain DOM over the canvas, pinned to the top of the raised state
      at.set(centre[0], centre[1], g.position.z + g.scale.z + 0.02).project(camera);
      tag.current.style.transform = `translate(${((at.x + 1) / 2) * size.width}px, ${((1 - at.y) / 2) * size.height}px) translate(-50%, calc(-100% - 10px))`;
    }
    if ((!still && start.current != null && t < 1) || settling) invalidate();
  });

  return (
    <group>
      <group ref={group}>
        <mesh
          geometry={geo}
          castShadow
          receiveShadow
          onPointerOver={(e) => {
            e.stopPropagation();
            onPick(state.name);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            onLeave(state.name);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onPick(state.name);
          }}
        >
          <meshStandardMaterial ref={mat} color={base} roughness={0.78} metalness={0} />
        </mesh>
        <lineSegments geometry={lines}>
          <lineBasicMaterial color={dark ? '#eef0f3' : '#0b0c0e'} transparent opacity={dark ? 0.32 : 0.28} />
        </lineSegments>
      </group>
    </group>
  );
}

function Scene({ states, active, onPick, onLeave, still, dark, startToken, tag }) {
  const box = useMemo(() => bounds(states), [states]);
  const start = useRef(null);
  const { clock, invalidate } = useThree();
  // South first, the way the monsoon arrives: each state waits by the latitude of its southern edge.
  const delays = useMemo(() => {
    const south = states.map((s) => Math.min(...s.geometry.coordinates.flatMap((p) => p[0].map((q) => q[1]))));
    const lo = Math.min(...south);
    const hi = Math.max(...south);
    return south.map((y) => ((y - lo) / Math.max(1, hi - lo)) * SPREAD);
  }, [states]);
  useEffect(() => {
    if (startToken) {
      start.current = clock.elapsedTime;
      invalidate();
    }
  }, [startToken, clock, invalidate]);

  return (
    <>
      <Rig box={box} />
      <hemisphereLight args={[dark ? '#c9d3e6' : '#ffffff', dark ? '#1a1f27' : '#b9c0ca', dark ? 0.9 : 1.15]} />
      <directionalLight
        position={[-2.2, -1.6, 4.2]}
        intensity={dark ? 1.6 : 1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-2.4}
        shadow-camera-right={2.4}
        shadow-camera-top={2.4}
        shadow-camera-bottom={-2.4}
        shadow-bias={-0.0004}
      />
      <mesh position={[(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, -0.001]} receiveShadow>
        <planeGeometry args={[(box.x1 - box.x0) * 1.6, (box.y1 - box.y0) * 1.6]} />
        <shadowMaterial transparent opacity={dark ? 0.35 : 0.16} />
      </mesh>
      {states.map((s, i) => (
        <State
          key={s.name}
          state={s}
          delay={delays[i]}
          start={start}
          still={still}
          active={active === s.name}
          dimmed={active != null && active !== s.name}
          dark={dark}
          onPick={onPick}
          onLeave={onLeave}
          tag={tag}
        />
      ))}
    </>
  );
}

export default function IndiaStates3D({ states, active, onPick, onLeave, still, dark, startToken, className, onFail }) {
  const tag = useRef(null);
  const picked = active ? states.find((s) => s.name === active) : null;
  return (
    <div className={className}>
      <Canvas
        frameloop="demand"
        shadows="percentage"
        dpr={[1, 1.75]}
        camera={{ fov: 30, near: 0.1, far: 50, position: [0, -3, 4.4] }}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        }}
        onPointerMissed={() => onLeave(null)}
        // a GPU that rejects a shader draws nothing: hand the stage back to the flat map
        onCreated={({ gl }) => {
          gl.debug.onShaderError = () => onFail?.();
        }}
        aria-hidden="true"
      >
        <Scene
          states={states}
          active={active}
          onPick={onPick}
          onLeave={onLeave}
          still={still}
          dark={dark}
          startToken={startToken}
          tag={tag}
        />
      </Canvas>
      <span ref={tag} className="states-tag" hidden={!picked} aria-hidden="true">
        {picked && (
          <>
            <span className="states-tag-name">{displayName(picked.name)}</span>
            <span className="states-tag-value">
              {picked.severePct30y == null ? 'No IMD districts' : `${picked.severePct30y}%`}
            </span>
          </>
        )}
      </span>
    </div>
  );
}
