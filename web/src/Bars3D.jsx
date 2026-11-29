// A 3D bar chart: districts (rows) by monsoon years (columns); each bar is the season's rain as a share of
// that district's normal. Below normal leans amber (dry), above leans blue (wet), normal is paper grey.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

const GAP = 1.7; // rows sit further apart than columns, so the district names have room
const DRY = new THREE.Color('#c98a00');
const MID = new THREE.Color('#d9d6cc');
const WET = new THREE.Color('#1f5fae');
const colourFor = (ratio) => {
  const c = new THREE.Color();
  if (ratio < 1) c.lerpColors(DRY, MID, Math.max(0, Math.min(1, (ratio - 0.4) / 0.6)));
  else c.lerpColors(MID, WET, Math.max(0, Math.min(1, (ratio - 1) / 0.8)));
  return c;
};

function Bars({ cells, cols, rows, onHover, hovered }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    cells.forEach((c, i) => {
      const h = Math.max(0.04, c.ratio * 1.6);
      o.position.set(c.x - (cols - 1) / 2, h / 2, (c.z - (rows - 1) / 2) * GAP);
      o.scale.set(0.72, h, 0.72);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, i === hovered ? new THREE.Color('#1c1d1a') : colourFor(c.ratio));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [cells, cols, rows, hovered]);
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, cells.length]}
      onPointerMove={(e) => { e.stopPropagation(); onHover(e.instanceId, e.nativeEvent); }}
      onPointerOut={() => onHover(null)}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.7} metalness={0} />
    </instancedMesh>
  );
}

export default function Bars3D({ districts, dark }) {
  const box = useRef(null);
  const portal = useRef(null); // labels mount here (drei Html without a portal can miss the first label)
  const [hover, setHover] = useState(null);
  const { cells, years, rows } = useMemo(() => {
    const yrs = Object.keys(districts[0]?.jjasByYear ?? {}).map(Number).sort((a, b) => a - b);
    const out = [];
    // The chosen district (first) stands in the front row, nearest the reader.
    districts.forEach((d, idx) => {
      const z = districts.length - 1 - idx;
      yrs.forEach((y, x) => {
        const mm = d.jjasByYear?.[y];
        if (mm != null && d.jjasNormalMm) out.push({ x, z, ratio: mm / d.jjasNormalMm, mm, year: y, district: d.district });
      });
    });
    return { cells: out, years: yrs, rows: districts.length };
  }, [districts]);
  const cols = years.length;
  const onHover = (i, ev) => {
    if (i == null || !box.current || !ev) return setHover(null);
    const r = box.current.getBoundingClientRect();
    return setHover({ i, x: ev.clientX - r.left, y: ev.clientY - r.top });
  };
  const cell = hover != null ? cells[hover.i] : null;
  return (
    <div className="bars3d" ref={box}>
      <Canvas dpr={[1, 2]} camera={{ position: [-cols * 0.12, cols * 0.62, cols * 1.3], fov: 34 }} gl={{ antialias: true, alpha: true }}
        aria-label={`3D bar chart of monsoon rain as a share of normal for ${districts.map((d) => d.district).join(', ')}, ${years[0]} to ${years[cols - 1]}.`}>
        <ambientLight intensity={dark ? 0.7 : 0.85} />
        <directionalLight position={[8, 14, 10]} intensity={dark ? 1.1 : 1.4} />
        <directionalLight position={[-10, 6, -6]} intensity={0.35} />
        <Bars cells={cells} cols={cols} rows={rows} onHover={onHover} hovered={hover?.i ?? null} />
        {/* the floor and the normal line: a thin plane at 100% */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <planeGeometry args={[cols + 1, (rows + 1) * GAP]} />
          <meshBasicMaterial color={dark ? '#1f201d' : '#eeebe2'} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.6, 0]}>
          <planeGeometry args={[cols + 1, (rows + 1) * GAP]} />
          <meshBasicMaterial color={dark ? '#ecebe3' : '#1c1d1a'} transparent opacity={0.06} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {districts.map((d, idx) => (
          <Html key={d.district} position={[-(cols - 1) / 2 - 1.6, 0, (districts.length - 1 - idx - (rows - 1) / 2) * GAP]} center portal={portal} className={`bars3d-label${idx === 0 ? ' is-key' : ''}`}>
            {d.district}
          </Html>
        ))}
        {years.filter((y, i) => i === 0 || i === cols - 1 || y % 5 === 0).map((y) => (
          <Html key={y} position={[years.indexOf(y) - (cols - 1) / 2, 0, ((rows - 1) / 2) * GAP + 1.6]} center portal={portal} className="bars3d-label is-year">{y}</Html>
        ))}
        <Html position={[(cols - 1) / 2 + 1.8, 1.6, (-(rows - 1) / 2) * GAP]} center portal={portal} className="bars3d-label is-ref">Normal</Html>
        <OrbitControls enableDamping dampingFactor={0.12} minDistance={8} maxDistance={cols * 1.6} maxPolarAngle={Math.PI / 2.1} target={[0, 0.6, 0]} />
      </Canvas>
      <div ref={portal} className="bars3d-html" />
      {cell && (
        <div className={`viz-tip${hover.x > (box.current?.clientWidth ?? 0) * 0.6 ? ' is-flip' : ''}`} style={{ left: hover.x, top: hover.y }} role="status">
          <b>{cell.district}, {cell.year}</b>
          <span>{Math.round(cell.mm)} mm</span>
          <span>{Math.round(cell.ratio * 100)}% of normal</span>
        </div>
      )}
    </div>
  );
}
