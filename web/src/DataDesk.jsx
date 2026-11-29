// The console's Data desk: every number MEGHNAAD holds about a district, drawn. One district at a time
// (the farmer's by default), then all of India, the day's reports, and a 3D view of the neighbourhood.
// Colour keeps its meaning: rain blue, dry amber, heat and lightning red, satellite violet.
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getDistrictsCached } from './api.js';
import { DISTRICT_LAYERS, DEFAULT_LAYER, layerById, formatValue, normName, yearWithData } from './mapLayers.js';
import {
  MONTHS, findDistrict, yearSeries, rainShares, gaugeSatSeries, ranked, histogram, median, neighbours, reportKinds, hourLabel,
} from './dataDesk.js';
import { friendlyError } from './errors.js';

const Bars3D = lazy(() => import('./Bars3D.jsx'));
const CropDesk = lazy(() => import('./CropDesk.jsx'));

const round = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d));
const niceMax = (v) => {
  if (!v) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
};

// ---------- shared pieces ----------

/** A tooltip that follows the pointer inside a plot. */
function useTip() {
  const [tip, setTip] = useState(null);
  const show = (e, content) => {
    const box = e.currentTarget.closest('.viz-plot');
    if (!box) return;
    const r = box.getBoundingClientRect();
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width * 0.6, content });
  };
  return [tip, show, () => setTip(null)];
}

/**
 * The plot's real width in CSS pixels. Charts lay themselves out in that width (viewBox = pixels), so text and
 * marks stay their true size on a phone instead of shrinking with the drawing.
 */
function useWidth(initial) {
  const ref = useRef(null);
  const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Plot({ tip, boxRef, children }) {
  return (
    <div className="viz-plot" ref={boxRef} onPointerLeave={tip?.hide}>
      {children}
      {tip?.tip && (
        <div className={`viz-tip${tip.tip.flip ? ' is-flip' : ''}`} style={{ left: tip.tip.x, top: tip.tip.y }} role="status">
          {tip.tip.content}
        </div>
      )}
    </div>
  );
}

function Figure({ title, sub, source, cols, rows, className = '', children }) {
  return (
    <figure className={`viz ${className}`}>
      <figcaption>
        <h3>{title}</h3>
        {sub && <p>{sub}</p>}
      </figcaption>
      {children}
      {(source || rows) && (
        <div className="viz-foot">
          {source && <p className="viz-source">{source}</p>}
          {rows?.length > 0 && (
            <details className="viz-table">
              <summary>Table</summary>
              <div className="viz-table-box">
                <table>
                  <thead><tr>{cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </figure>
  );
}

const Empty = ({ children }) => <p className="viz-empty">{children}</p>;

// ---------- District ----------

/** The main chart: every monsoon since 1996 against the normal, the scenario's year marked. */
function YearBars({ rec, year }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(752);
  const s = yearSeries(rec);
  if (!s.length) return <Empty>No yearly monsoon totals for this district.</Empty>;
  const W = pw - 136; const H = pw < 480 ? 112 : 132;
  const every = W < 360 ? 10 : 5;
  const gapBars = Math.ceil(36 / (W / s.length)); // a year label needs about 36 px clear of the first and last
  const normal = rec.jjasNormalMm;
  const max = niceMax(Math.max(...s.map((d) => d.mm), normal ?? 0));
  const bw = W / s.length;
  const y = (v) => H - (v / max) * H;
  const key = s.some((d) => d.year === year) ? year : s[s.length - 1].year;
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-40 -8 ${W + 136} ${H + 30}`} className="viz-svg" role="img"
        aria-label={`Monsoon rain in ${rec.district} each year from ${s[0].year} to ${s[s.length - 1].year}; normal ${normal} mm.`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="viz-grid" x1={0} x2={W} y1={y(f * max)} y2={y(f * max)} />
            <text className="viz-axis" x={-8} y={y(f * max) + 4} textAnchor="end">{Math.round(f * max)}</text>
          </g>
        ))}
        {s.map((d, i) => (
          <g key={d.year}>
            <rect className={`viz-bar tone-rain${d.year === key ? ' is-key' : ''}`} x={i * bw + 1} y={y(d.mm)} width={Math.max(1, bw - 2)} height={H - y(d.mm)} rx={2} />
            <rect className="viz-hit" x={i * bw} y={0} width={bw} height={H}
              onPointerMove={(e) => show(e, <><b>{d.year}</b><span>{d.mm} mm</span>{normal ? <span>{Math.round((d.mm / normal) * 100)}% of normal</span> : null}</>)} />
          </g>
        ))}
        {normal != null && (
          <g className="viz-ref">
            <line x1={0} x2={W} y1={y(normal)} y2={y(normal)} />
            <text x={W + 6} y={y(normal) + 4}>Normal {normal} mm</text>
          </g>
        )}
        {s.filter((d, i) => i === 0 || i === s.length - 1 || (d.year % every === 0 && i >= gapBars && i <= s.length - 1 - gapBars)).map((d) => (
          <text key={d.year} className="viz-axis" x={s.indexOf(d) * bw + bw / 2} y={H + 16} textAnchor="middle">{d.year}</text>
        ))}
        <text className="viz-label" x={s.findIndex((d) => d.year === key) * bw + bw / 2} y={y(s.find((d) => d.year === key).mm) - 6} textAnchor="middle">{key}</text>
      </svg>
    </Plot>
  );
}

/** Gauges and satellite, year by year: two lines, labelled at their ends. */
function GaugeSat({ rec }) {
  const [tip, show, hide] = useTip();
  const [at, setAt] = useState(null);
  const [box, pw] = useWidth(404);
  const s = gaugeSatSeries(rec);
  if (s.length < 2) return <Empty>No satellite comparison for this district.</Empty>;
  const W = pw - 116; const H = 112;
  const max = niceMax(Math.max(...s.flatMap((d) => [d.imd ?? 0, d.imerg ?? 0])));
  const x = (i) => (i / (s.length - 1)) * W;
  const y = (v) => H - (v / max) * H;
  const path = (k) => s.map((d, i) => (d[k] == null ? null : `${x(i)},${y(d[k])}`)).filter(Boolean).join(' L');
  const last = s[s.length - 1];
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-34 -8 ${W + 116} ${H + 28}`} className="viz-svg" role="img" aria-label={`Monsoon rain measured by IMD gauges and by NASA's satellite, ${s[0].year} to ${last.year}.`}
        onPointerLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="viz-grid" x1={0} x2={W} y1={y(f * max)} y2={y(f * max)} />
            <text className="viz-axis" x={-6} y={y(f * max) + 4} textAnchor="end">{Math.round(f * max)}</text>
          </g>
        ))}
        {at != null && <line className="viz-cross" x1={x(at)} x2={x(at)} y1={0} y2={H} />}
        <path className="viz-line tone-gauge" d={`M${path('imd')}`} />
        <path className="viz-line tone-sat" d={`M${path('imerg')}`} />
        {(() => {
          // End labels, pushed apart when the two lines finish close together.
          let g = y(last.imd ?? 0); let t = y(last.imerg ?? 0);
          if (Math.abs(g - t) < 12) { const mid = (g + t) / 2; const up = t <= g; t = mid + (up ? -6 : 6); g = mid + (up ? 6 : -6); }
          return (
            <>
              {last.imd != null && <text className="viz-end" x={W + 6} y={g + 4}>Gauges</text>}
              {last.imerg != null && <text className="viz-end" x={W + 6} y={t + 4}>Satellite</text>}
            </>
          );
        })()}
        {s.map((d, i) => (
          <rect key={d.year} className="viz-hit" x={x(i) - W / s.length / 2} y={0} width={W / s.length} height={H}
            onPointerMove={(e) => { setAt(i); show(e, <><b>{d.year}</b><span><i className="viz-key tone-gauge" />Gauges {round(d.imd)} mm</span><span><i className="viz-key tone-sat" />Satellite {round(d.imerg)} mm</span></>); }} />
        ))}
        <text className="viz-axis" x={0} y={H + 16}>{s[0].year}</text>
        <text className="viz-axis" x={W} y={H + 16} textAnchor="end">{last.year}</text>
      </svg>
      <p className="viz-legend"><span><i className="viz-key tone-gauge" />IMD gauges</span><span><i className="viz-key tone-sat" />NASA IMERG satellite</span></p>
    </Plot>
  );
}

/** Where a normal year's rain falls: a donut of the four monsoon months and the rest. */
function RainDonut({ rec }) {
  const [tip, show, hide] = useTip();
  const s = rainShares(rec);
  if (!s) return <Empty>No monthly normals for this district.</Empty>;
  const R = 56; const r = 36; const gap = 0.025;
  let a0 = -Math.PI / 2;
  const arcs = s.parts.map((p, i) => {
    const sweep = (p.pct / 100) * Math.PI * 2;
    const a1 = a0 + sweep;
    const s0 = a0 + (sweep > gap * 2 ? gap : 0); const s1 = a1 - (sweep > gap * 2 ? gap : 0);
    const big = s1 - s0 > Math.PI ? 1 : 0;
    const pt = (rad, ang) => `${Math.cos(ang) * rad},${Math.sin(ang) * rad}`;
    const d = `M${pt(R, s0)} A${R},${R} 0 ${big} 1 ${pt(R, s1)} L${pt(r, s1)} A${r},${r} 0 ${big} 0 ${pt(r, s0)} Z`;
    a0 = a1;
    return { ...p, d, i };
  });
  return (
    <Plot tip={{ tip, hide }}>
      <div className="viz-donut">
        <svg viewBox="-60 -60 120 120" className="viz-svg viz-donut-svg" role="img"
          aria-label={`A normal year in ${rec.district}: ${s.parts.map((p) => `${p.label} ${Math.round(p.pct)}%`).join(', ')}.`}>
          {arcs.map((a) => (
            <path key={a.label} d={a.d} className={`viz-seg ${a.rest ? 'seg-rest' : `seg-${a.i}`}`}
              onPointerMove={(e) => show(e, <><b>{a.label}</b><span>{Math.round(a.mm)} mm, {Math.round(a.pct)}% of the year</span></>)} />
          ))}
          <text className="viz-donut-n" y={2} textAnchor="middle">{Math.round(s.total)}</text>
          <text className="viz-axis" y={14} textAnchor="middle">mm a year</text>
        </svg>
        <ul className="viz-parts">
          {s.parts.map((p, i) => (
            <li key={p.label}><i className={`viz-key ${p.rest ? 'seg-rest' : `seg-${i}`}`} /><span>{p.label}</span><b>{Math.round(p.pct)}%</b></li>
          ))}
        </ul>
      </div>
    </Plot>
  );
}

/** Twelve months of normal rain; the wettest month carries the colour. */
function MonthBars({ rec }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(276);
  const m = rec?.monthlyNormalMm;
  if (!Array.isArray(m)) return <Empty>No monthly normals.</Empty>;
  const W = pw - 36; const H = 96; const max = niceMax(Math.max(...m));
  const bw = W / 12; const wettest = m.indexOf(Math.max(...m));
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-30 -8 ${W + 36} ${H + 26}`} className="viz-svg" role="img" aria-label={`Normal rain by month in ${rec.district}; wettest ${MONTHS[wettest]}, ${m[wettest]} mm.`}>
        {[0, 1].map((f) => (
          <g key={f}><line className="viz-grid" x1={0} x2={W} y1={H - f * H} y2={H - f * H} /><text className="viz-axis" x={-6} y={H - f * H + 4} textAnchor="end">{f * max}</text></g>
        ))}
        {m.map((v, i) => (
          <g key={MONTHS[i]}>
            <rect className={`viz-bar tone-rain${i === wettest ? ' is-key' : ''}`} x={i * bw + 2} y={H - (v / max) * H} width={bw - 4} height={(v / max) * H} rx={2} />
            <rect className="viz-hit" x={i * bw} y={0} width={bw} height={H} onPointerMove={(e) => show(e, <><b>{MONTHS[i]}</b><span>{v} mm in a normal year</span></>)} />
            <text className="viz-axis" x={i * bw + bw / 2} y={H + 14} textAnchor="middle">{MONTHS[i][0]}</text>
          </g>
        ))}
      </svg>
    </Plot>
  );
}

/** Day highs and night lows by month: one measure, one axis, the range between them shaded. */
function TempBand({ rec }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(316);
  const hi = rec?.temperature?.tmaxNormalC; const lo = rec?.temperature?.tminNormalC;
  if (!Array.isArray(hi) || !Array.isArray(lo)) return <Empty>No temperature normals.</Empty>;
  const W = pw - 104; const H = 96;
  const min = Math.floor(Math.min(...lo) / 5) * 5; const max = Math.ceil(Math.max(...hi) / 5) * 5;
  const x = (i) => (i / 11) * W; const y = (v) => H - ((v - min) / (max - min)) * H;
  const line = (a) => a.map((v, i) => `${x(i)},${y(v)}`).join(' L');
  const band = `M${line(hi)} L${[...lo].reverse().map((v, i) => `${x(11 - i)},${y(v)}`).join(' L')} Z`;
  const hot = hi.indexOf(Math.max(...hi));
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-30 -14 ${W + 104} ${H + 32}`} className="viz-svg" role="img" aria-label={`Normal day highs and night lows in ${rec.district}; hottest ${MONTHS[hot]} at ${hi[hot]} °C.`}>
        {[min, (min + max) / 2, max].map((v) => (
          <g key={v}><line className="viz-grid" x1={0} x2={W} y1={y(v)} y2={y(v)} /><text className="viz-axis" x={-6} y={y(v) + 4} textAnchor="end">{v}°</text></g>
        ))}
        <path className="viz-band tone-heat" d={band} />
        <path className="viz-line tone-heat" d={`M${line(hi)}`} />
        <path className="viz-line tone-cool" d={`M${line(lo)}`} />
        <text className="viz-end" x={W + 6} y={y(hi[11]) + 4}>Day high</text>
        <text className="viz-end" x={W + 6} y={y(lo[11]) + 4}>Night low</text>
        <circle className="viz-dot tone-heat" cx={x(hot)} cy={y(hi[hot])} r={3.5} />
        <text className="viz-label" x={x(hot)} y={y(hi[hot]) - 7} textAnchor="middle">{hi[hot]}°</text>
        {hi.map((v, i) => (
          <rect key={i} className="viz-hit" x={x(i) - W / 24} y={-8} width={W / 12} height={H + 8}
            onPointerMove={(e) => show(e, <><b>{MONTHS[i]}</b><span>Day {v} °C</span><span>Night {lo[i]} °C</span></>)} />
        ))}
        {[0, 3, 6, 9, 11].map((i) => <text key={i} className="viz-axis" x={x(i)} y={H + 14} textAnchor="middle">{MONTHS[i]}</text>)}
      </svg>
    </Plot>
  );
}

/** Lightning by hour of the day, as a clock: the peak hour carries the colour. */
function LightningClock({ rec }) {
  const [tip, show, hide] = useTip();
  const h = rec?.lightning?.hourlySharePct;
  if (!Array.isArray(h) || h.length !== 24) return <Empty>No lightning profile for this district.</Empty>;
  const max = Math.max(...h) || 1; const peak = h.indexOf(max);
  const r0 = 20; const r1 = 54;
  const wedge = (i, v) => {
    const a0 = (i / 24) * Math.PI * 2 - Math.PI / 2 + 0.03; const a1 = ((i + 1) / 24) * Math.PI * 2 - Math.PI / 2 - 0.03;
    const rr = r0 + (v / max) * (r1 - r0);
    const p = (rad, a) => `${Math.cos(a) * rad},${Math.sin(a) * rad}`;
    return `M${p(r0, a0)} L${p(rr, a0)} A${rr},${rr} 0 0 1 ${p(rr, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)} Z`;
  };
  return (
    <Plot tip={{ tip, hide }}>
      <svg viewBox="-70 -66 140 132" className="viz-svg viz-clock" role="img" aria-label={`Lightning in ${rec.district} by hour; peak at ${hourLabel(peak)}.`}>
        <circle className="viz-grid" r={r1} fill="none" />
        <circle className="viz-grid" r={r0} fill="none" />
        {h.map((v, i) => (
          <path key={i} d={wedge(i, v)} className={`viz-wedge${i === peak ? ' is-key' : ''}`}
            onPointerMove={(e) => show(e, <><b>{hourLabel(i)} to {hourLabel((i + 1) % 24)}</b><span>{v}% of the year's flashes</span></>)} />
        ))}
        {[0, 6, 12, 18].map((i) => {
          const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
          return <text key={i} className="viz-axis" x={Math.cos(a) * 62} y={Math.sin(a) * 62 + 4} textAnchor="middle">{String(i).padStart(2, '0')}</text>;
        })}
        <text className="viz-donut-n is-small" y={2} textAnchor="middle">{hourLabel(peak)}</text>
        <text className="viz-axis" y={12} textAnchor="middle">peak</text>
      </svg>
    </Plot>
  );
}

function DistrictView({ rec, year }) {
  const years = yearSeries(rec);
  const gs = gaugeSatSeries(rec);
  const shares = rainShares(rec);
  return (
    <div className="viz-grid-district">
      <Figure className="is-main" title={`Monsoon rain in ${rec.district}, every year`}
        sub={rec.jjasCvPct != null ? `June to September. It swings ${rec.jjasCvPct}% from year to year; driest ${rec.driestYear}, wettest ${rec.wettestYear}.` : 'June to September'}
        source="IMD 0.25° gridded rainfall" cols={['Year', 'Rain (mm)', '% of normal']}
        rows={years.map((d) => [d.year, d.mm, rec.jjasNormalMm ? Math.round((d.mm / rec.jjasNormalMm) * 100) : '—'])}>
        <YearBars rec={rec} year={year} />
      </Figure>
      <Figure title="Gauges against the satellite" source="IMD gauges, NASA GPM IMERG" cols={['Year', 'Gauges (mm)', 'Satellite (mm)']}
        rows={gs.map((d) => [d.year, round(d.imd), round(d.imerg)])}>
        <GaugeSat rec={rec} />
      </Figure>
      <Figure title="Where a normal year's rain falls" source="IMD normals, 1991-2020" cols={['Part', 'mm', 'Share']}
        rows={shares?.parts.map((p) => [p.label, Math.round(p.mm), `${Math.round(p.pct)}%`])}>
        <RainDonut rec={rec} />
      </Figure>
      <Figure title="Rain by month" source="IMD normals" cols={['Month', 'mm']} rows={rec.monthlyNormalMm?.map((v, i) => [MONTHS[i], v])}>
        <MonthBars rec={rec} />
      </Figure>
      <Figure title="Day and night temperature" source="IMD gridded temperature" cols={['Month', 'High °C', 'Low °C']}
        rows={rec.temperature?.tmaxNormalC?.map((v, i) => [MONTHS[i], v, rec.temperature.tminNormalC?.[i]])}>
        <TempBand rec={rec} />
      </Figure>
      <Figure title="When lightning strikes" source="NASA TRMM LIS, 1998-2013, local time" cols={['Hour', 'Share of flashes']}
        rows={rec.lightning?.hourlySharePct?.map((v, i) => [hourLabel(i), `${v}%`])}>
        <LightningClock rec={rec} />
      </Figure>
    </div>
  );
}

// ---------- All India ----------

function RankBars({ data, layer, mine }) {
  const max = Math.max(...data.rows.map((r) => Math.abs(r.v))) || 1;
  return (
    <ol className="rank-list">
      {data.rows.map((r, i) => {
        const me = normName(r.name) === normName(mine);
        return (
          <li key={r.name} className={`${me ? 'is-key' : ''}${me && i === data.rows.length - 1 && r.rank > data.rows.length ? ' is-apart' : ''}`}>
            <span className="rank-n">{r.rank}</span>
            <span className="rank-name">{r.name}</span>
            <span className="rank-track"><span className={`rank-fill ramp-${layer.ramp}`} style={{ width: `${(Math.abs(r.v) / max) * 100}%` }} /></span>
            <span className="rank-v">{formatValue(layer, r.v)}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Histogram({ values, mineV, layer }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(316);
  const bins = histogram(values, 18);
  if (!bins.length) return <Empty>No values.</Empty>;
  const W = pw - 16; const H = 96; const max = Math.max(...bins.map((b) => b.count));
  const lo = bins[0].lo; const hi = bins[bins.length - 1].hi;
  const x = (v) => ((v - lo) / (hi - lo)) * W;
  const med = median(values);
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-8 -14 ${W + 16} ${H + 34}`} className="viz-svg" role="img" aria-label={`How ${values.length} districts spread on ${layer.label}; median ${formatValue(layer, med)}.`}>
        <line className="viz-grid" x1={0} x2={W} y1={H} y2={H} />
        {bins.map((b) => {
          const isMine = mineV != null && mineV >= b.lo && (mineV < b.hi || b === bins[bins.length - 1]);
          return (
            <g key={b.lo}>
              <rect className={`viz-bar ramp-${layer.ramp}${isMine ? ' is-key' : ''}`} x={x(b.lo) + 1} y={H - (b.count / max) * H} width={Math.max(1, x(b.hi) - x(b.lo) - 2)} height={(b.count / max) * H} rx={2} />
              <rect className="viz-hit" x={x(b.lo)} y={0} width={x(b.hi) - x(b.lo)} height={H}
                onPointerMove={(e) => show(e, <><b>{formatValue(layer, b.lo)} to {formatValue(layer, b.hi)}</b><span>{b.count} districts</span></>)} />
            </g>
          );
        })}
        {med != null && <g className="viz-ref"><line x1={x(med)} x2={x(med)} y1={-6} y2={H} /><text x={x(med) + 4} y={-4}>Median</text></g>}
        <text className="viz-axis" x={0} y={H + 16}>{formatValue(layer, lo)}</text>
        <text className="viz-axis" x={W} y={H + 16} textAnchor="end">{formatValue(layer, hi)}</text>
      </svg>
    </Plot>
  );
}

/** Every district: how much its monsoon swings (x) against how often sowing rain turns false (y). */
function Scatter({ districts, mine }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(344);
  const pts = districts.filter((d) => d.jjasCvPct != null && d.severePct30y != null);
  if (pts.length < 3) return <Empty>Needs the all-India table from the server.</Empty>;
  const W = pw - 44; const H = pw < 400 ? 132 : 150;
  const xMax = niceMax(Math.max(...pts.map((d) => d.jjasCvPct))); const yMax = niceMax(Math.max(...pts.map((d) => d.severePct30y)));
  const x = (v) => (v / xMax) * W; const y = (v) => H - (v / yMax) * H;
  const me = pts.find((d) => normName(d.district) === normName(mine));
  return (
    <Plot tip={{ tip, hide }} boxRef={box}>
      <svg viewBox={`-34 -10 ${W + 44} ${H + 40}`} className="viz-svg" role="img" aria-label={`${pts.length} districts: monsoon variability against severe false starts.`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="viz-grid" x1={0} x2={W} y1={y(f * yMax)} y2={y(f * yMax)} />
            <text className="viz-axis" x={-6} y={y(f * yMax) + 4} textAnchor="end">{Math.round(f * yMax)}%</text>
            <text className="viz-axis" x={x(f * xMax)} y={H + 14} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}>{Math.round(f * xMax)}%</text>
          </g>
        ))}
        {pts.map((d) => (
          <circle key={d.district} className="viz-pt" cx={x(d.jjasCvPct)} cy={y(d.severePct30y)} r={2.6}
            onPointerMove={(e) => show(e, <><b>{d.district}</b><span>Swings {d.jjasCvPct}%</span><span>Severe false starts {d.severePct30y}%</span></>)} />
        ))}
        {me && (
          <g>
            <circle className="viz-pt is-key" cx={x(me.jjasCvPct)} cy={y(me.severePct30y)} r={5} />
            <text className="viz-label" x={x(me.jjasCvPct) + 8} y={y(me.severePct30y) + 4}>{me.district}</text>
          </g>
        )}
        <text className="viz-axis" x={W / 2} y={H + 30} textAnchor="middle">Year-to-year swing of monsoon rain</text>
      </svg>
    </Plot>
  );
}

function IndiaView({ districts, layerId, onLayer, year, mine }) {
  const layer = layerById(layerId) ?? layerById(DEFAULT_LAYER);
  const yr = layer.byYear ? yearWithData(districts, year) : undefined;
  const data = useMemo(() => ranked(districts, layer, yr, mine, 14), [districts, layer, yr, mine]);
  const values = useMemo(() => districts.map((d) => layer.get(d, yr)).filter((v) => v != null && Number.isFinite(Number(v))).map(Number), [districts, layer, yr]);
  return (
    <div className="viz-grid-india">
      <div className="viz-controls">
        <label className="map-layer-pick">
          <span>Compare districts by</span>
          <select value={layer.id} onChange={(e) => onLayer(e.target.value)}>
            {DISTRICT_LAYERS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <p className="viz-note">{data.mine ? `${mine}: ${formatValue(layer, data.mine.v)}, ${data.mine.rank} of ${data.total}` : `${data.total} districts`}</p>
      </div>
      <Figure className="is-rank" title={`Highest ${data.rows.length} districts`} source={layer.source}
        cols={['Rank', 'District', layer.unit]} rows={data.rows.map((r) => [r.rank, r.name, formatValue(layer, r.v)])}>
        {data.rows.length ? <RankBars data={data} layer={layer} mine={mine} /> : <Empty>No values for this layer.</Empty>}
      </Figure>
      <Figure title="How all districts spread" sub={layer.label} source={layer.source}>
        <Histogram values={values} mineV={data.mine?.v ?? null} layer={layer} />
      </Figure>
      <Figure title="Swingy monsoons, false starts" sub="Each dot a district" source="IMD gridded rainfall, last 30 monsoons">
        <Scatter districts={districts} mine={mine} />
      </Figure>
    </div>
  );
}

// ---------- Reports ----------

function ReportsView({ reports }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(320);
  const kinds = reportKinds(reports);
  const total = reports.length;
  const rain = [...reports].filter((r) => r.rainMm != null).sort((a, b) => b.rainMm - a.rainMm).slice(0, 12);
  const maxRain = Math.max(...rain.map((r) => r.rainMm), 1);
  if (!total) return <Empty>No rain reports for this day yet. Report rain on the phone and it shows up here.</Empty>;
  const parts = [
    { k: 'farmer', label: 'Farmer reports', n: kinds.farmer },
    { k: 'simulated', label: 'Simulated', n: kinds.simulated },
    { k: 'flagged', label: 'Flagged as fake', n: kinds.flagged },
  ];
  const W = pw - 20;
  return (
    <div className="viz-grid-reports">
      <Figure title={`${total} rain reports`} sub="By kind" cols={['Kind', 'Reports']} rows={parts.map((p) => [p.label, p.n])}>
        <div className="seg-bar" role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(', ')}>
          {parts.filter((p) => p.n).map((p) => <span key={p.k} className={`seg-part kind-${p.k}`} style={{ flexGrow: p.n }} />)}
        </div>
        <ul className="viz-parts is-row">
          {parts.map((p) => <li key={p.k}><i className={`viz-key kind-${p.k}`} /><span>{p.label}</span><b>{p.n}</b></li>)}
        </ul>
      </Figure>
      <Figure title="How much rain each village reported" source="Reports on the map" cols={['Village', 'mm', 'Trust']}
        rows={rain.map((r) => [r.village ?? '—', r.rainMm, round(r.trust, 2)])}>
        <ol className="rank-list">
          {rain.map((r) => (
            <li key={r.id}>
              <span className="rank-name">{r.village ?? 'Unknown'}</span>
              <span className="rank-track"><span className={`rank-fill ${r.trust != null && r.trust < 0.3 ? 'kind-flagged' : 'ramp-rain'}`} style={{ width: `${(r.rainMm / maxRain) * 100}%` }} /></span>
              <span className="rank-v">{round(r.rainMm)} mm</span>
            </li>
          ))}
        </ol>
      </Figure>
      <Figure title="How far MEGHNAAD trusts each report" sub="Below 0.3 a report is flagged" source="Crowd agent">
        <Plot tip={{ tip, hide }} boxRef={box}>
          <svg viewBox={`-10 -14 ${W + 20} 64`} className="viz-svg" role="img" aria-label={`Trust of ${total} reports from 0 to 1.`}>
            <rect className="viz-zone" x={0} y={0} width={W * 0.3} height={28} />
            <text className="viz-axis" x={4} y={-4}>Flagged</text>
            <line className="viz-grid" x1={0} x2={W} y1={28} y2={28} />
            {reports.filter((r) => r.trust != null).map((r, i) => (
              <circle key={r.id ?? i} className={`viz-pt${r.trust < 0.3 ? ' is-flagged' : ''}`} cx={r.trust * W} cy={14 + ((i % 3) - 1) * 6} r={4}
                onPointerMove={(e) => show(e, <><b>{r.village ?? 'Report'}</b><span>Trust {round(r.trust, 2)}</span><span>{round(r.rainMm)} mm</span></>)} />
            ))}
            {[0, 0.5, 1].map((v) => <text key={v} className="viz-axis" x={v * W} y={44} textAnchor={v === 0 ? 'start' : v === 1 ? 'end' : 'middle'}>{v}</text>)}
          </svg>
        </Plot>
      </Figure>
    </div>
  );
}

// ---------- the desk ----------

const VIEWS = [
  { id: 'district', label: 'District' },
  { id: 'india', label: 'All India' },
  { id: 'reports', label: 'Reports' },
  { id: 'crops', label: 'Crops' },
  { id: '3d', label: '3D' },
];

export default function DataDesk({ district = 'Amreli', year, layer, onLayerChange, reports = [], onExtrudeMap, dark }) {
  const [table, setTable] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState('district');
  const [pick, setPick] = useState(district);
  useEffect(() => { setPick(district); }, [district]);
  useEffect(() => {
    let alive = true;
    getDistrictsCached().then((d) => alive && setTable(d?.districts ?? [])).catch((err) => alive && setError(friendlyError(err)));
    return () => { alive = false; };
  }, [error]);
  const names = useMemo(() => (table ?? []).map((d) => d.district).sort((a, b) => a.localeCompare(b)), [table]);
  const rec = findDistrict(table, pick) ?? findDistrict(table, district) ?? table?.[0] ?? null;

  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setError(null)}>Try again</button>
      </div>
    );
  }
  if (!table) return <div className="proof-skeleton" role="status" aria-label="Loading the district table"><span /><span /><span /></div>;

  const onKey = (e) => {
    const i = VIEWS.findIndex((v) => v.id === view);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = VIEWS[(i + (e.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length];
      setView(next.id);
      document.getElementById(`dd-tab-${next.id}`)?.focus();
    }
  };

  return (
    <div className="dd">
      <div className="dd-bar">
        <div className="dd-tabs" role="tablist" aria-label="Data views" onKeyDown={onKey}>
          {VIEWS.map((v) => (
            <button key={v.id} id={`dd-tab-${v.id}`} type="button" role="tab" aria-selected={view === v.id} tabIndex={view === v.id ? 0 : -1}
              aria-controls="dd-panel" onClick={() => setView(v.id)}>{v.label}</button>
          ))}
        </div>
        {names.length > 1 && (
          <label className="dd-pick">
            <span className="sr-only">District</span>
            <select value={rec?.district ?? ''} onChange={(e) => setPick(e.target.value)}>
              {names.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      <div id="dd-panel" role="tabpanel" aria-labelledby={`dd-tab-${view}`} className="dd-panel" key={view}>
        {!rec ? <Empty>No district data from the server.</Empty>
          : view === 'district' ? <DistrictView rec={rec} year={year} />
          : view === 'india' ? <IndiaView districts={table} layerId={layer} onLayer={onLayerChange} year={year} mine={rec.district} />
          : view === 'reports' ? <ReportsView reports={reports} />
          : view === 'crops' ? (
            <Suspense fallback={<div className="proof-skeleton" role="status" aria-label="Loading the crop calendar"><span /><span /><span /></div>}>
              <CropDesk district={rec.district} />
            </Suspense>
          )
          : (
            <div className="viz-grid-3d">
              <Figure className="is-3d" title={`${rec.district} and its neighbours, every monsoon`}
                sub="Height is the season's rain as a share of each district's normal. Drag to turn, scroll to zoom."
                source="IMD 0.25° gridded rainfall"
                cols={['District', ...yearSeries(rec).map((d) => d.year)]}
                rows={neighbours(table, rec, 6).map((d) => [d.district, ...yearSeries(rec).map((y) => (d.jjasByYear?.[y.year] && d.jjasNormalMm ? `${Math.round((d.jjasByYear[y.year] / d.jjasNormalMm) * 100)}%` : '—'))])}>
                <Suspense fallback={<div className="bars3d is-loading" role="status">Loading the 3D view…</div>}>
                  <Bars3D districts={neighbours(table, rec, 6)} dark={dark} />
                </Suspense>
                <p className="viz-legend is-scale"><span>Drier than normal</span><i className="scale-diverging" /><span>Wetter</span></p>
              </Figure>
              <div className="dd-3d-map">
                <p>The same numbers can stand up on the map: every district raised by the layer you pick.</p>
                <button type="button" className="btn btn-primary" onClick={onExtrudeMap}>Raise the map in 3D</button>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}
