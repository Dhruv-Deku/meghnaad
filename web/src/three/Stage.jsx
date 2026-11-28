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

function FallingDrops({ geometry, base, zoom }) {
  const refs = useRef([]);
  const ripple = useRef();
  const still = useMemo(reducedMotion, []);
  const normal = useMemo(() => new THREE.Vector3(...base).normalize(), [base]);
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), normal.clone().negate()), [normal]);
  const ringQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal), [normal]);
  const group = useRef();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const z = zoom?.current ?? { scale: 1, show: true };
    if (group.current) group.current.visible = z.show;
    const k = 1 / Math.pow(z.scale, 0.8);
    refs.current.forEach((m, i) => {
      if (!m) return;
      const p = still ? 0.5 : ((t * 0.55 + i / 3) % 1);
      m.position.copy(normal).multiplyScalar(1.0 + (1 - p) * 0.3);
      m.scale.setScalar(0.016 * k * (p < 0.92 ? 1 : (1 - p) / 0.08));
    });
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
      <mesh position={normal.clone().multiplyScalar(1.003)}>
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

function DetailPatch({ dark }) {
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
        key={dark ? 'patch-dark' : 'patch-light'}
        map={day}
        alphaMap={feather}
        transparent
        depthWrite={false}
        color={dark ? '#6f7f9c' : '#ffffff'}
        emissiveMap={dark ? night : null}
        emissive={dark ? '#ffd9a0' : '#000000'}
        emissiveIntensity={dark ? 1.4 : 0}
        roughness={0.85}
        metalness={0}
      />
    </mesh>
  );
}

/**
 * The Earth, flown by scroll: progress 0 is the whole planet turning beside the headline,
 * 0.35 brings India to the centre, 0.8 is close over Saurashtra with rain landing on Chital.
 */
function Earth({ dark, progress }) {
  // Phones and small screens get the 2K Earth: a quarter of the pixels, no visible loss at that size.
  const small = useMemo(() => window.innerWidth < 900, []);
  const [day, night] = useTexture(small
    ? ['/textures/earth-day.jpg', '/textures/earth-night.jpg']
    : ['/textures/earth-day-4k.jpg', '/textures/earth-night-4k.jpg']);
  const gl = useThree((st) => st.gl);
  useMemo(() => {
    const aniso = gl.capabilities.getMaxAnisotropy();
    day.anisotropy = aniso;
    night.anisotropy = aniso;
  }, [day, night, gl]);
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
  const zoom = useRef({ scale: 1, show: false });
  const still = useMemo(reducedMotion, []);
  const narrow = useThree((st) => st.size.width < 700);
  const face = faceRotation(CHITAL.lat, CHITAL.lon);
  const marker = useMemo(() => latLonToVec(CHITAL.lat, CHITAL.lon, 1), []);
  const atmosphere = useMemo(() => ({
    uColor: { value: new THREE.Color('#5aa2ff') },
    uPower: { value: 3.0 },
    uStrength: { value: 0.9 },
  }), []);
  atmosphere.uStrength.value = dark ? 0.9 : 0.32;
  const baseCloud = dark ? 0.3 : 0.6;

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const target = still ? 0.45 : (progress ? progress.value : 0.45);
    smooth.current += (target - smooth.current) * Math.min(1, delta * 5);
    const p = smooth.current;
    const a = ease(0, 0.35, p); // turn India to the centre
    const b = ease(0.35, 0.8, p); // fly in over Saurashtra
    const scale = lerp(narrow ? 0.62 : 0.74, 1.45, a) + (3.1 - 1.45) * b;
    zoom.current.scale = scale;
    zoom.current.show = a > 0.65;
    if (rig.current) {
      rig.current.scale.setScalar(scale);
      rig.current.position.set(lerp(narrow ? 0 : 0.82, 0, a), lerp(narrow ? -0.5 : 0, 0, a), -Math.max(0, scale - 1) * 0.75);
    }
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
              key={dark ? 'earth-dark' : 'earth-light'}
              map={day}
              color={dark ? '#6f7f9c' : '#ffffff'}
              emissiveMap={dark ? night : null}
              emissive={dark ? '#ffd9a0' : '#000000'}
              emissiveIntensity={dark ? 1.4 : 0}
              roughness={0.85}
              metalness={0}
            />
          </mesh>
          <Suspense fallback={null}>
            <DetailPatch dark={dark} />
          </Suspense>
          <mesh ref={cloudRef} scale={1.012}>
            <sphereGeometry args={[1, 64, 48]} />
            <meshStandardMaterial ref={cloudMat} map={clouds} transparent opacity={baseCloud} depthWrite={false} />
          </mesh>
          {dropGeometry && <FallingDrops geometry={dropGeometry} base={marker} zoom={zoom} />}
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
          blending={dark ? THREE.AdditiveBlending : THREE.NormalBlending}
        />
      </mesh>
    </group>
  );
}

function GlobeScene({ dark, progress }) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 3.2]} fov={38} />
      <ambientLight intensity={dark ? 0.32 : 1.05} />
      <directionalLight position={dark ? [-2.2, 1.6, 3] : [-1.3, 1.4, 3.2]} intensity={dark ? 1.6 : 2.0} />
      {dark && <Stars radius={60} depth={30} count={3000} factor={3} saturation={0} fade speed={0.3} />}
      <Suspense fallback={null}>
        <Earth dark={dark} progress={progress} />
      </Suspense>
    </>
  );
}

/**
 * Hero globe on a canvas of its own, flown by `progress` (.value runs 0 to 1 with the scroll).
 * It lives inside the pinned hero, so the hero's captions can sit above it.
 */
export function GlobeCanvas({ dark, progress, className }) {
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
        <GlobeScene dark={dark} progress={progress} />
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
