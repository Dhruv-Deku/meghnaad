// All 3D on the story pages. One shared WebGL canvas (Port3D) draws every <View>, so the site holds a
// single context however many scenes it shows. Everything loads from /public: no CDN, works offline.
// Scroll drives the scenes through plain progress objects (motion.js), never through React state.
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { View, PerspectiveCamera, useTexture, useGLTF, Float, Stars, Environment, Lightformer, Html } from '@react-three/drei';
import { latLonToVec, faceRotation } from './geo3d.js';

const CHITAL = { lat: 21.7402, lon: 71.2268 };
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The one canvas behind the page. Views draw into it where their DOM boxes are. */
export function Port3D({ active = true }) {
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      className="stage-canvas"
      eventSource={document.getElementById('root')}
      eventPrefix="client"
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <View.Port />
    </Canvas>
  );
}

// ---------- procedural cloud layer (tileable fBm value noise, made once) ----------
let cloudTexture = null;
function makeCloudTexture(w = 1024, h = 512) {
  if (cloudTexture) return cloudTexture;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const noise = (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi % period, yi);
    const b = hash((xi + 1) % period, yi);
    const c = hash(xi % period, yi + 1);
    const d = hash((xi + 1) % period, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  for (let y = 0; y < h; y++) {
    const lat = Math.abs(y / h - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      let f = 0;
      let amp = 0.55;
      let freq = 6;
      for (let o = 0; o < 5; o++) {
        f += amp * noise((x / w) * freq, (y / h) * freq * 0.5, freq);
        amp *= 0.5;
        freq *= 2;
      }
      const band = 0.85 + 0.25 * Math.cos(lat * Math.PI * 3);
      const density = Math.min(1, Math.max(0, (f * band - 0.48) * 3.2));
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(density * 235);
    }
  }
  ctx.putImageData(img, 0, 0);
  cloudTexture = new THREE.CanvasTexture(canvas);
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  cloudTexture.wrapS = THREE.RepeatWrapping;
  return cloudTexture;
}

const atmosphereShader = {
  vertexShader: /* glsl */ `
    varying vec3 vNormal;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uPower;
    uniform float uStrength;
    varying vec3 vNormal;
    void main() {
      // back faces: dot is about -0.45 at the Earth's rim and 0 at the outer edge
      float d = -dot(vNormal, vec3(0.0, 0.0, 1.0));
      float i = pow(clamp(d / 0.45, 0.0, 1.0), uPower);
      gl_FragColor = vec4(uColor, i * uStrength);
    }`,
};

// ---------- the space look: one sun, a day side and a night side ----------
// The camera never turns, so view space and world space share their directions: the sun can be given as a
// constant. The night map (NASA Earth at Night) glows only where the sun is down, with a soft dusk between.
const SUN_DIR = new THREE.Vector3(-1.6, 0.6, 1.6).normalize();
function nightSide(shader) {
  shader.uniforms.uSun = { value: SUN_DIR };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSun;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= smoothstep(0.1, -0.2, dot(normal, uSun));');
}

// ---------- the rain grids over Saurashtra ----------
// IMD's gridded rainfall has a value every 0.25° (cell edges at .125 and .375), forecast models such as ECMWF IFS
// every 0.1° (edges at .05). Lines fade out with distance from Chital so the grid reads as a lens, not a net.
const IMD_CELL = { step: 0.25, off: 0.125 };
const FORECAST_CELL = { step: 0.1, off: 0.05 };
const cellOf = ({ step, off }, x) => {
  const lo = Math.floor((x - off) / step) * step + off;
  return [lo, lo + step];
};

function gridGeometry({ step, off }, span, r) {
  const pos = [];
  const col = [];
  const cosLat = Math.cos(CHITAL.lat * DEG);
  const push = (lat, lon) => {
    pos.push(...latLonToVec(lat, lon, r));
    const d = Math.hypot(lat - CHITAL.lat, (lon - CHITAL.lon) * cosLat) / span;
    const a = Math.max(0, 1 - d);
    col.push(1, 1, 1, a);
  };
  const lat0 = cellOf({ step, off }, CHITAL.lat - span)[0];
  const lon0 = cellOf({ step, off }, CHITAL.lon - span)[0];
  const n = Math.ceil((2 * span) / step) + 1;
  const seg = step / 2;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j < 2 * n; j++) {
      const lat = lat0 + i * step;
      const lon = lon0 + j * seg;
      push(lat, lon); push(lat, lon + seg); // a parallel
      const lon2 = lon0 + i * step;
      const lat2 = lat0 + j * seg;
      push(lat2, lon2); push(lat2 + seg, lon2); // a meridian
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

/** The one cell Chital falls in, as a curved patch just above the ground. */
function cellGeometry(cell, r) {
  const [lat0, lat1] = cellOf(cell, CHITAL.lat);
  const [lon0, lon1] = cellOf(cell, CHITAL.lon);
  return new THREE.SphereGeometry(r, 6, 6, (lon0 + 180) * DEG, (lon1 - lon0) * DEG, (90 - lat1) * DEG, (lat1 - lat0) * DEG);
}

/** The same cell's edge, as a closed line. */
function cellEdge(cell, r) {
  const [lat0, lat1] = cellOf(cell, CHITAL.lat);
  const [lon0, lon1] = cellOf(cell, CHITAL.lon);
  const pts = [[lat0, lon0], [lat0, lon1], [lat1, lon1], [lat1, lon0]].map(([la, lo]) => new THREE.Vector3(...latLonToVec(la, lo, r)));
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function RainGrids({ fade }) {
  const imd = useMemo(() => gridGeometry(IMD_CELL, 3, 1.0015), []);
  const fc = useMemo(() => gridGeometry(FORECAST_CELL, 1.4, 1.0016), []);
  const imdCell = useMemo(() => cellGeometry(IMD_CELL, 1.0013), []);
  const fcCell = useMemo(() => cellGeometry(FORECAST_CELL, 1.0014), []);
  const imdEdge = useMemo(() => cellEdge(IMD_CELL, 1.0017), []);
  const fcEdge = useMemo(() => cellEdge(FORECAST_CELL, 1.0018), []);
  const mats = useRef([]);
  useFrame(() => {
    const f = fade.current;
    const imdOn = f.imd * (1 - 0.65 * f.fc); // the coarse grid steps back while the fine one shows
    const [a, b, c, d, e, g] = mats.current;
    if (a) a.opacity = imdOn;
    if (b) b.opacity = f.fc;
    if (c) c.opacity = 0.6 * imdOn;
    if (d) d.opacity = 0.8 * f.fc;
    if (e) e.opacity = f.imd;
    if (g) g.opacity = f.fc;
  });
  const set = (i) => (m) => { mats.current[i] = m; };
  const glow = { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending };
  return (
    <group renderOrder={2}>
      <lineSegments geometry={imd}>
        <lineBasicMaterial ref={set(0)} color="#9cc2ff" vertexColors {...glow} />
      </lineSegments>
      <lineSegments geometry={fc}>
        <lineBasicMaterial ref={set(1)} color="#ffd27a" vertexColors {...glow} />
      </lineSegments>
      <mesh geometry={imdCell}>
        <meshBasicMaterial ref={set(2)} color="#2f6bff" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={fcCell}>
        <meshBasicMaterial ref={set(3)} color="#ffa600" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <lineLoop geometry={imdEdge}>
        <lineBasicMaterial ref={set(4)} color="#ffffff" transparent opacity={0} depthWrite={false} />
      </lineLoop>
      <lineLoop geometry={fcEdge}>
        <lineBasicMaterial ref={set(5)} color="#fff3d6" transparent opacity={0} depthWrite={false} />
      </lineLoop>
    </group>
  );
}

/** Ramesh's words, pinned to Chital once the flight lands. */
function VoicePin({ base, show }) {
  const el = useRef(null);
  const pos = useMemo(() => new THREE.Vector3(...base).multiplyScalar(1.003), [base]);
  useFrame(() => {
    if (el.current) el.current.style.opacity = String(show.current);
  });
  return (
    <Html position={pos} zIndexRange={[3, 1]} style={{ pointerEvents: 'none' }}>
      <div ref={el} className="globe-voice" style={{ opacity: 0 }}>
        <span className="globe-voice__said" lang="hi-Latn">“Do ghante moosladhaar hui. Khet mein paani bhar gaya.”</span>
        <span className="globe-voice__read">Ramesh, Chital · read back as about 120 mm</span>
      </div>
    </Html>
  );
}

function FallingDrops({ geometry, base, zoom }) {
  const refs = useRef([]);
  const ripple = useRef();
  const dot = useRef();
  const still = useMemo(reducedMotion, []);
  const normal = useMemo(() => new THREE.Vector3(...base).normalize(), [base]);
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), normal.clone().negate()), [normal]);
  const ringQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal), [normal]);
  const group = useRef();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const z = zoom?.current ?? { scale: 1, show: true };
    if (group.current) group.current.visible = z.show;
    const k = (1 / Math.pow(z.scale, 0.8)) * (1 - 0.75 * (z.near ?? 0)); // smaller as the camera dives in
    refs.current.forEach((m, i) => {
      if (!m) return;
      const p = still ? 0.5 : ((t * 0.55 + i / 3) % 1);
      m.position.copy(normal).multiplyScalar(1.0 + (1 - p) * 0.3);
      m.scale.setScalar(0.016 * k * (p < 0.92 ? 1 : (1 - p) / 0.08));
    });
    if (dot.current) dot.current.scale.setScalar(1 - 0.75 * (z.near ?? 0));
    if (ripple.current) {
      const p = still ? 0.5 : (t * 0.55) % 1;
      ripple.current.scale.setScalar((0.008 + p * 0.04) * k);
      ripple.current.material.opacity = 0.9 * (1 - p);
    }
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => (refs.current[i] = el)} geometry={geometry} quaternion={quat}>
          <meshStandardMaterial color="#5aa2ff" emissive="#1f6fd1" emissiveIntensity={0.6} roughness={0.15} />
        </mesh>
      ))}
      <mesh ref={ripple} position={normal.clone().multiplyScalar(1.004)} quaternion={ringQuat}>
        <ringGeometry args={[0.8, 1, 48]} />
        <meshBasicMaterial color="#5aa2ff" transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={dot} position={normal.clone().multiplyScalar(1.003)}>
        <sphereGeometry args={[0.005, 16, 8]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

// ---------- India detail patch ----------
// The whole-Earth texture has about 11 px per degree; flown in over Gujarat that blurs. Over the region the camera
// visits we lay a crop of NASA's full-resolution Blue Marble (67 px per degree) and Earth at Night, cut on the
// same plate carrée grid, onto a partial sphere just above the globe. A feathered edge hides the join.
const PATCH = { lon0: 39, lon1: 99, lat0: 0, lat1: 42 }; // wide enough that its edge stays off screen at full zoom
const DEG = Math.PI / 180;

let featherTexture = null;
function makeFeather(size = 256, edge = 0.07) {
  if (featherTexture) return featherTexture;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.min(x, size - 1 - x, y, size - 1 - y) / size;
      const t = Math.min(1, d / edge);
      const a = Math.round(255 * t * t * (3 - 2 * t));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = a; // alphaMap reads the green channel
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  featherTexture = new THREE.CanvasTexture(c);
  return featherTexture;
}

function DetailPatch({ dark, space }) {
  const small = useMemo(() => window.innerWidth < 900, []);
  const [day, night] = useTexture(small
    ? ['/textures/india-day-sm.jpg', '/textures/india-night-sm.jpg']
    : ['/textures/india-day.jpg', '/textures/india-night.jpg']);
  const gl = useThree((st) => st.gl);
  useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy();
    day.anisotropy = aniso;
    night.anisotropy = aniso;
  }, [day, night, gl]);
  const feather = useMemo(() => makeFeather(), []);
  const geometry = useMemo(() => new THREE.SphereGeometry(
    1.0006, 160, 112,
    (PATCH.lon0 + 180) * DEG, (PATCH.lon1 - PATCH.lon0) * DEG,
    (90 - PATCH.lat1) * DEG, (PATCH.lat1 - PATCH.lat0) * DEG,
  ), []);
  return (
    <mesh geometry={geometry} renderOrder={1}>
      <meshStandardMaterial
        key={space ? 'patch-space' : dark ? 'patch-dark' : 'patch-light'}
        map={day}
        alphaMap={feather}
        transparent
        depthWrite={false}
        color={dark && !space ? '#6f7f9c' : '#ffffff'}
        emissiveMap={dark || space ? night : null}
        emissive={dark || space ? '#ffd9a0' : '#000000'}
        emissiveIntensity={space ? 1.8 : dark ? 1.4 : 0}
        onBeforeCompile={space ? nightSide : undefined}
        roughness={0.85}
        metalness={0}
      />
    </mesh>
  );
}

/**
 * The Earth, flown by scroll: progress 0 is the whole planet turning beside the headline, 0.3 brings India to the
 * centre, 0.55 is over Saurashtra, 0.84 has dived to about 600 km across, where IMD's 27 km grid and then a forecast
 * model's 9 km grid light up around Chital; from 0.86 the grids give way to rain landing on the village.
 * `space` is the story page's opener: a starfield, a sun, and city lights on the night side.
 */
function Earth({ dark, space, progress }) {
  // Phones and small screens get the 2K Earth: a quarter of the pixels, no visible loss at that size.
  const small = useMemo(() => window.innerWidth < 900, []);
  const [day, nightMap] = useTexture(small
    ? ['/textures/earth-day.jpg', '/textures/earth-night.jpg']
    : ['/textures/earth-day-4k.jpg', '/textures/earth-night-4k.jpg']);
  const gl = useThree((st) => st.gl);
  useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy();
    day.anisotropy = aniso;
    nightMap.anisotropy = aniso;
  }, [day, nightMap, gl]);
  const clouds = useMemo(() => makeCloudTexture(), []);
  const { scene: dropScene } = useGLTF('/models/raindrop.glb', false);
  const dropGeometry = useMemo(() => {
    let g = null;
    dropScene.traverse((o) => { if (!g && o.isMesh) g = o.geometry; });
    return g;
  }, [dropScene]);
  const rig = useRef();
  const tiltRef = useRef();
  const spin = useRef();
  const cloudRef = useRef();
  const cloudMat = useRef();
  const smooth = useRef(progress ? progress.value : 0.5);
  const zoom = useRef({ scale: 1, show: false, near: 0 });
  const fade = useRef({ imd: 0, fc: 0 });
  const pin = useRef(0);
  const still = useMemo(reducedMotion, []);
  const narrow = useThree((st) => st.size.width < 700);
  const face = faceRotation(CHITAL.lat, CHITAL.lon);
  const marker = useMemo(() => latLonToVec(CHITAL.lat, CHITAL.lon, 1), []);
  const night = dark || space;
  const atmosphere = useMemo(() => ({
    uColor: { value: new THREE.Color('#5aa2ff') },
    uPower: { value: 3.0 },
    uStrength: { value: 0.9 },
  }), []);
  atmosphere.uStrength.value = space ? 1.0 : dark ? 0.9 : 0.32;
  const baseCloud = space ? 0.42 : dark ? 0.3 : 0.6;

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const target = still ? 0.45 : (progress ? progress.value : 0.45);
    smooth.current += (target - smooth.current) * Math.min(1, delta * 5);
    const p = smooth.current;
    const a = ease(0, 0.3, p); // turn India to the centre
    const b = ease(0.3, 0.55, p); // fly in over Saurashtra
    const c = ease(0.55, 0.84, p); // dive to about 600 km across, onto the rain grids
    const scale = lerp(narrow ? 0.62 : 0.74, 1.45, a) + (3.1 - 1.45) * b;
    const z = -Math.max(0, scale - 1) * 0.75 + c * 1.25;
    zoom.current.scale = scale;
    zoom.current.near = c;
    zoom.current.show = a > 0.65 && (!space || p < 0.48 || p > 0.84); // the rain steps aside while the grids show Chital's cell
    if (rig.current) {
      rig.current.scale.setScalar(scale);
      rig.current.position.set(lerp(narrow ? 0 : 0.82, 0, a), lerp(narrow ? -0.5 : 0, 0, a), z);
    }
    const out = 1 - ease(0.82, 0.88, p);
    fade.current.imd = ease(0.5, 0.58, p) * out;
    fade.current.fc = ease(0.66, 0.72, p) * out;
    pin.current = ease(0.86, 0.92, p);
    // How many km the view spans, top to bottom, at the ground facing the camera (the page's readout shows it).
    if (progress) progress.viewKm = (2 * (CAM_Z - z - scale) * Math.tan((FOV / 2) * DEG) * 6371) / scale;
    if (tiltRef.current) tiltRef.current.rotation.x = face.x - lerp(0.3, 0, a);
    if (spin.current) {
      const drift = still ? 0 : t * 0.07;
      spin.current.rotation.y = face.y + (1 - a) * (-1.6 + drift) + (still ? 0 : Math.sin(t * 0.1) * 0.08 * (1 - b));
    }
    if (cloudRef.current && !still) cloudRef.current.rotation.y += delta * 0.012;
    if (cloudMat.current) cloudMat.current.opacity = baseCloud * (1 - 0.9 * b); // clear skies over the detail
  });

  return (
    <group ref={rig}>
      <group ref={tiltRef}>
        <group ref={spin}>
          <mesh>
            <sphereGeometry args={[1, 128, 96]} />
            <meshStandardMaterial
              key={space ? 'earth-space' : dark ? 'earth-dark' : 'earth-light'}
              map={day}
              color={dark && !space ? '#6f7f9c' : '#ffffff'}
              emissiveMap={night ? nightMap : null}
              emissive={night ? '#ffd9a0' : '#000000'}
              emissiveIntensity={space ? 1.8 : dark ? 1.4 : 0}
              onBeforeCompile={space ? nightSide : undefined}
              roughness={0.85}
              metalness={0}
            />
          </mesh>
          <Suspense fallback={null}>
            <DetailPatch dark={dark} space={space} />
          </Suspense>
          <mesh ref={cloudRef} scale={1.012}>
            <sphereGeometry args={[1, 64, 48]} />
            <meshStandardMaterial ref={cloudMat} map={clouds} transparent opacity={baseCloud} depthWrite={false} />
          </mesh>
          {space && <RainGrids fade={fade} />}
          {dropGeometry && <FallingDrops geometry={dropGeometry} base={marker} zoom={zoom} />}
          {space && <VoicePin base={marker} show={pin} />}
        </group>
      </group>
      <mesh scale={1.12}>
        <sphereGeometry args={[1, 64, 48]} />
        <shaderMaterial
          args={[atmosphereShader]}
          uniforms={atmosphere}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={night ? THREE.AdditiveBlending : THREE.NormalBlending}
        />
      </mesh>
    </group>
  );
}

const CAM_Z = 3.2;
const FOV = 38;

function GlobeScene({ dark, space, progress }) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, CAM_Z]} fov={FOV} />
      {space ? (
        <>
          <ambientLight intensity={0.05} />
          <directionalLight position={SUN_DIR.clone().multiplyScalar(5).toArray()} intensity={4.5} />
        </>
      ) : (
        <>
          <ambientLight intensity={dark ? 0.32 : 1.05} />
          <directionalLight position={dark ? [-2.2, 1.6, 3] : [-1.3, 1.4, 3.2]} intensity={dark ? 1.6 : 2.0} />
        </>
      )}
      {(dark || space) && <Stars radius={60} depth={30} count={space ? 5000 : 3000} factor={3} saturation={0} fade speed={0.3} />}
      <Suspense fallback={null}>
        <Earth dark={dark} space={space} progress={progress} />
      </Suspense>
    </>
  );
}

/**
 * Hero globe on a canvas of its own, flown by `progress` (.value runs 0 to 1 with the scroll).
 * It lives inside the pinned hero, so the hero's captions can sit above it.
 */
export function GlobeCanvas({ dark, space, progress, className }) {
  // Stop drawing once the hero has scrolled away; start again when it comes back.
  const box = useRef(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: '100px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={className}>
      <Canvas frameloop={onScreen ? 'always' : 'never'} dpr={[1, 1.75]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
        <GlobeScene dark={dark} space={space} progress={progress} />
      </Canvas>
    </div>
  );
}

/** The same globe drawn through the shared canvas. */
export function GlobeView({ dark, className, progress }) {
  return (
    <View className={className}>
      <PerspectiveCamera makeDefault position={[0, 0, 3.2]} fov={38} />
      <ambientLight intensity={dark ? 0.32 : 1.05} />
      <directionalLight position={dark ? [-2.2, 1.6, 3] : [-1.3, 1.4, 3.2]} intensity={dark ? 1.6 : 2.0} />
      {dark && <Stars radius={60} depth={30} count={3000} factor={3} saturation={0} fade speed={0.3} />}
      <Suspense fallback={null}>
        <Earth dark={dark} progress={progress} />
      </Suspense>
    </View>
  );
}

function Model({ url, scale = 1, sway = 0.45, progress }) {
  const { scene } = useGLTF(url, false);
  const copy = useMemo(() => scene.clone(true), [scene]);
  const ref = useRef();
  const still = useMemo(reducedMotion, []);
  const [hover, setHover] = useState(false);
  const extra = useRef(0);
  useFrame(({ clock }, delta) => {
    if (!ref.current || still) return;
    if (hover) extra.current += delta * 2.2; // a full turn while the pointer is on it
    else extra.current *= 0.92; // ease back to facing the viewer
    const scrollTurn = progress ? (progress.value - 0.5) * 1.1 : 0;
    ref.current.rotation.y = Math.sin(clock.elapsedTime * 0.6) * sway * (progress ? 0.35 : 1) + scrollTurn + (extra.current % (Math.PI * 2));
  });
  return (
    <group ref={ref} scale={scale} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)}>
      <primitive object={copy} />
    </group>
  );
}

/** One Blender model in its own box on the page. */
export function ModelView({ url, scale, tilt = [0.15, -0.5, 0], y = 0, className, dark, progress }) {
  const still = useMemo(reducedMotion, []);
  return (
    <View className={className}>
      <PerspectiveCamera makeDefault position={[0, 0, 4.2]} fov={32} />
      <ambientLight intensity={dark ? 0.5 : 0.8} />
      <directionalLight position={[3, 4, 5]} intensity={dark ? 1.8 : 2.4} />
      <directionalLight position={[-4, -1, 2]} intensity={0.6} color="#e4e8e6" />
      <Environment resolution={128}>
        {/* a neutral studio: metal reflects grey, not black, and no light is tinted */}
        <color attach="background" args={[dark ? '#2a3036' : '#8f969b']} />
        <Lightformer form="rect" intensity={3} position={[0, 3, 4]} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[-4, 0, 2]} scale={[2, 4, 1]} color="#eef1ef" />
        <Lightformer form="circle" intensity={2} position={[4, 1, -2]} scale={2} />
      </Environment>
      <Suspense fallback={null}>
        <Float speed={still ? 0 : 1.4} rotationIntensity={still ? 0 : 0.2} floatIntensity={still ? 0 : 0.5}>
          <group rotation={tilt} position-y={y}>
            <Model url={url} scale={scale} progress={progress} />
          </group>
        </Float>
      </Suspense>
    </View>
  );
}

useGLTF.preload('/models/raindrop.glb', false);

// ---------- the console's levitating phone ----------
// smartphone.glb (built in Blender): 0.715 x 1.47 x 0.078 units, glass front at z = +0.039.
// The call UI is real DOM laid onto the glass with drei <Html transform>. drei maps 1 CSS px to
// distanceFactor / 400 world units, so a 360 px wide screen spans the 0.655-unit glass exactly.
const SCREEN = { px: 360, w: 0.655, z: 0.0398 };

function PhoneScene({ dark, ringing, portal, children }) {
  const { scene } = useGLTF('/models/smartphone.glb', false);
  const model = useMemo(() => scene.clone(true), [scene]);
  const rig = useRef();
  const pointer = useRef({ x: 0, y: 0 });
  const still = useMemo(reducedMotion, []);

  useEffect(() => {
    const on = (e) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, []);

  useFrame(({ clock }, delta) => {
    const g = rig.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const k = Math.min(1, delta * 2.5);
    // turns a little toward the pointer, drifts slowly, bobs as if floating
    const ry = still ? -0.12 : -0.16 + pointer.current.x * 0.16 + Math.sin(t * 0.45) * 0.05;
    const rx = still ? 0.03 : 0.03 + pointer.current.y * 0.08 + Math.sin(t * 0.6) * 0.015;
    g.rotation.y += (ry - g.rotation.y) * k;
    g.rotation.x += (rx - g.rotation.x) * k;
    g.position.y = still ? 0 : Math.sin(t * 1.05) * 0.035;
    // buzzes in short bursts while MEGHNAAD is calling
    const buzz = ringing && !still && Math.sin(t * 4) > 0.2;
    g.rotation.z = buzz ? Math.sin(t * 70) * 0.014 : g.rotation.z * 0.8;
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 3.55]} fov={28} />
      <ambientLight intensity={dark ? 0.35 : 0.55} />
      <directionalLight position={[2.5, 3, 4]} intensity={dark ? 1.4 : 1.8} />
      <Environment resolution={256}>
        {/* a neutral studio grey, so the aluminium never reflects pure black between the softboxes */}
        <color attach="background" args={[dark ? '#3a4458' : '#8f99a6']} />
        <Lightformer form="rect" intensity={4} position={[0, 3, 2.5]} rotation-x={Math.PI / 2.4} scale={[6, 2.4, 1]} />
        <Lightformer form="rect" intensity={2.4} position={[-3.2, 0.4, 1.5]} rotation-y={Math.PI / 2.6} scale={[1.2, 5, 1]} color="#cfe2ff" />
        <Lightformer form="rect" intensity={2.4} position={[3.2, -0.2, 1.5]} rotation-y={-Math.PI / 2.6} scale={[1.2, 5, 1]} />
        <Lightformer form="ring" intensity={1.6} position={[0, 0, -3]} scale={3} color="#9cc4ff" />
      </Environment>
      <group ref={rig}>
        <primitive object={model} />
        <Html
          transform
          portal={portal}
          position={[0, 0, SCREEN.z]}
          distanceFactor={(SCREEN.w * 400) / SCREEN.px}
          className="phone-screen-html"
          zIndexRange={[20, 10]}
        >
          {children}
        </Html>
      </group>
    </>
  );
}

/** A levitating smartphone over the map, with the live call UI on its screen. */
export function PhoneCanvas({ dark, ringing, className, children }) {
  const portal = useRef(null);
  return (
    <div className={className}>
      <Canvas dpr={[1, 2]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} style={{ pointerEvents: 'none' }}>
        <Suspense fallback={null}>
          <PhoneScene dark={dark} ringing={ringing} portal={portal}>{children}</PhoneScene>
        </Suspense>
      </Canvas>
      <div ref={portal} className="phone-html-layer" />
    </div>
  );
}

useGLTF.preload('/models/smartphone.glb', false);
