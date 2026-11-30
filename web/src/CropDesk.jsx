// The Data desk's Crops view: for the district on show, which months suit sowing each of 121 crops (FAO ECOCROP
// crop needs against IMD 1991-2020 normals), how long each takes, and the temperatures each likes against this
// district's year. Green is a crop that fits; blue is rain that can carry it; amber is the district's own climate.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getCrops } from './api.js';
import { friendlyError } from './errors.js';
import { CROP_GROUPS, fitLevel, inSowSeason, inLocalWindow, suitNow, cropLabel, calendarRows } from './cropDesk.js';
import './crops.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FIT_WORD = { good: 'best for sowing', fair: 'suitable for sowing', poor: 'does not suit' };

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

function useWidth(initial) {
  const ref = useRef(null);
  const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Plot({ tip, hide, boxRef, children }) {
  return (
    <div className="viz-plot" ref={boxRef} onPointerLeave={hide}>
      {children}
      {tip && (
        <div className={`viz-tip${tip.flip ? ' is-flip' : ''}`} style={{ left: tip.x, top: tip.y }} role="status">{tip.content}</div>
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
    </figure>
  );
}

/** Crops down, months across: each cell is how well sowing in that month suits the crop here. */
function Calendar({ data, rows, month }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(760);
  const LW = Math.min(190, Math.round(pw * 0.34));
  const W = pw - LW; const cw = W / 12; const RH = 20; const H = rows.length * RH;
  return (
    <Plot tip={tip} hide={hide} boxRef={box}>
      <svg viewBox={`0 -22 ${pw} ${H + 26}`} className="viz-svg" role="img"
        aria-label={`Sowing fit by month in ${data.district} for ${rows.length} crops. ${MONTH_NAMES[month]} is marked.`}>
        <rect className="crop-now" x={LW + month * cw} y={-22} width={cw} height={H + 24} rx={3} />
        {MONTHS.map((m, i) => (
          <text key={m} className={`viz-axis${i === month ? ' crop-now-label' : ''}`} x={LW + i * cw + cw / 2} y={-8} textAnchor="middle">{pw < 520 ? m[0] : m}</text>
        ))}
        {rows.map((c, r) => (
          <g key={c.key} transform={`translate(0 ${r * RH})`}>
            <text className="crop-row-label" x={LW - 8} y={RH / 2 + 4} textAnchor="end">{cropLabel(c)}</text>
            {c.irrigated.map((s, m) => {
              const level = fitLevel(s);
              const season = inSowSeason(c, m, data.sowMonths);
              const rain = c.rainfed[m] >= 0.8;
              return (
                <g key={m}>
                  <rect className={`crop-cell is-${level}`} x={LW + m * cw + 1.5} y={2} width={cw - 3} height={RH - 4} rx={2} />
                  {season && <rect className="crop-season" x={LW + m * cw + 1.5} y={2} width={cw - 3} height={RH - 4} rx={2} />}
                  {rain && <circle className="crop-rain" cx={LW + m * cw + cw - 6} cy={RH / 2} r={2.6} />}
                  {inLocalWindow(c, m) && <rect className="crop-local" x={LW + m * cw + 4} y={RH - 6} width={cw - 8} height={3} rx={1.5} />}
                  <rect className="viz-hit" x={LW + m * cw} y={0} width={cw} height={RH}
                    onPointerMove={(e) => show(e, (
                      <>
                        <b>{cropLabel(c)}, sown in {MONTH_NAMES[m]}</b>
                        <span>{FIT_WORD[level]} (temperature fit {Math.round(s * 100)}%)</span>
                        <span>{rain ? 'Rain alone can carry it' : 'Needs irrigation'}</span>
                        {c.season && <span>{c.season === 'kharif' ? 'Kharif: sown June-July' : 'Rabi: sown October-November'}</span>}
                        {c.lifespan === 'perennial' && <span>Planted once, for years</span>}
                        {c.localWindow && <span>{data.district} sowing window {c.localWindow.from} to {c.localWindow.to} (MM-DD): {c.localWindow.source}</span>}
                      </>
                    ))} />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </Plot>
  );
}

/** Days from sowing to harvest, the range across varieties worldwide. */
function Durations({ rows }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(360);
  const list = rows.filter((c) => c.lifespan !== 'perennial' && c.cycleDays).sort((a, b) => a.cycleDays[0] - b.cycleDays[0]);
  if (!list.length) return <p className="viz-empty">Planted once and kept for years: no sowing-to-harvest days.</p>;
  const LW = Math.min(150, Math.round(pw * 0.38)); const W = pw - LW - 10; const RH = 18;
  const max = Math.min(365, Math.max(...list.map((c) => c.cycleDays[1])));
  const x = (d) => LW + (Math.min(d, max) / max) * W;
  const ticks = [0, 60, 120, 180, 240, 300, 365].filter((t) => t <= max);
  return (
    <Plot tip={tip} hide={hide} boxRef={box}>
      <svg viewBox={`0 0 ${pw} ${list.length * RH + 20}`} className="viz-svg" role="img" aria-label={`Days to harvest for ${list.length} crops.`}>
        {ticks.map((t) => (
          <g key={t}><line className="viz-grid" x1={x(t)} x2={x(t)} y1={0} y2={list.length * RH} /><text className="viz-axis" x={x(t)} y={list.length * RH + 14} textAnchor="middle">{t}</text></g>
        ))}
        {list.map((c, i) => (
          <g key={c.key} transform={`translate(0 ${i * RH})`}>
            <text className="crop-row-label" x={LW - 8} y={RH / 2 + 4} textAnchor="end">{c.names.en}</text>
            <rect className="crop-range" x={x(c.cycleDays[0])} y={5} width={Math.max(3, x(c.cycleDays[1]) - x(c.cycleDays[0]))} height={RH - 10} rx={3} />
            <rect className="viz-hit" x={0} y={0} width={pw} height={RH}
              onPointerMove={(e) => show(e, <><b>{cropLabel(c)}</b><span>{c.cycleDays[0]} to {c.cycleDays[1]} days, by variety</span></>)} />
          </g>
        ))}
      </svg>
    </Plot>
  );
}

/** The temperature each crop likes (thick) and survives (thin), against the district's months (amber band). */
function TempFit({ data, rows, month }) {
  const [tip, show, hide] = useTip();
  const [box, pw] = useWidth(360);
  const LW = Math.min(150, Math.round(pw * 0.38)); const W = pw - LW - 10; const RH = 18; const H = rows.length * RH;
  const lo = 0; const hi = 45;
  const x = (t) => LW + ((Math.max(lo, Math.min(hi, t)) - lo) / (hi - lo)) * W;
  const cold = Math.min(...data.tavgC); const warm = Math.max(...data.tavgC); const now = data.tavgC[month];
  return (
    <Plot tip={tip} hide={hide} boxRef={box}>
      <svg viewBox={`0 0 ${pw} ${H + 20}`} className="viz-svg" role="img"
        aria-label={`Temperatures each crop likes against ${data.district}, whose months average ${cold} to ${warm} °C.`}>
        <rect className="crop-band" x={x(cold)} y={0} width={x(warm) - x(cold)} height={H} />
        <line className="crop-now-line" x1={x(now)} x2={x(now)} y1={0} y2={H} />
        {[0, 10, 20, 30, 40].map((t) => (
          <g key={t}><line className="viz-grid" x1={x(t)} x2={x(t)} y1={H} y2={H + 4} /><text className="viz-axis" x={x(t)} y={H + 15} textAnchor="middle">{t}°</text></g>
        ))}
        {rows.map((c, i) => (
          <g key={c.key} transform={`translate(0 ${i * RH})`}>
            <text className="crop-row-label" x={LW - 8} y={RH / 2 + 4} textAnchor="end">{c.names.en}</text>
            <line className="crop-abs" x1={x(c.tempAbsC[0])} x2={x(c.tempAbsC[1])} y1={RH / 2} y2={RH / 2} />
            <rect className="crop-range" x={x(c.tempOptC[0])} y={5} width={Math.max(3, x(c.tempOptC[1]) - x(c.tempOptC[0]))} height={RH - 10} rx={3} />
            <rect className="viz-hit" x={0} y={0} width={pw} height={RH}
              onPointerMove={(e) => show(e, (
                <>
                  <b>{cropLabel(c)}</b>
                  <span>Grows best at {c.tempOptC[0]}-{c.tempOptC[1]} °C (monthly average)</span>
                  <span>Survives {c.tempAbsC[0]}-{c.tempAbsC[1]} °C</span>
                  <span>{data.district}: {cold}-{warm} °C across the year, {now} °C in {MONTH_NAMES[month]}</span>
                </>
              ))} />
          </g>
        ))}
      </svg>
    </Plot>
  );
}

export default function CropDesk({ district, month = new Date().getMonth() }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [group, setGroup] = useState('field');
  useEffect(() => {
    let alive = true;
    setData(null);
    getCrops(district).then((d) => alive && setData(d)).catch((err) => alive && setError(friendlyError(err)));
    return () => { alive = false; };
  }, [district, error]);
  const rows = useMemo(() => calendarRows(data?.crops, group), [data, group]);

  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setError(null)}>Try again</button>
      </div>
    );
  }
  if (!data) return <div className="proof-skeleton" role="status" aria-label="Loading the crop calendar"><span /><span /><span /></div>;

  const g = CROP_GROUPS.find((x) => x.id === group);
  const now = suitNow(data.crops, group, month, data.sowMonths);
  const perennialOnly = rows.every((c) => c.lifespan === 'perennial');
  const src = 'FAO ECOCROP crop needs; IMD district normals 1991-2020; kharif/rabi from Arthapedia';

  return (
    <div className="crop-desk">
      <div className="crop-groups" role="group" aria-label="Crop group">
        {CROP_GROUPS.map((x) => (
          <button key={x.id} type="button" aria-pressed={group === x.id} onClick={() => setGroup(x.id)}>{x.label}</button>
        ))}
      </div>
      <p className="crop-now-text">
        {perennialOnly
          ? <>{data.district}: the climate suits <b>{rows.filter((c) => c.irrigated[0] >= 0.8).length}</b> of {rows.length} fruit trees by temperature; rain alone carries <b>{rows.filter((c) => c.rainfed[0] >= 0.8).length}</b>.</>
          : <>Sown in <b>{MONTH_NAMES[month]}</b> in {data.district}: <b>{now.ok.length}</b> of {now.total} {g.label.toLowerCase()} suit it{group === 'field' ? ' by temperature and season' : ' by temperature'}; rain alone carries <b>{now.rainOnly.length}</b>.
            {now.ok.length > 0 && <span className="crop-now-list"> {now.ok.slice(0, 8).map((c) => c.names.en).join(', ')}{now.ok.length > 8 ? '…' : ''}</span>}</>}
      </p>
      <div className="crop-grid">
        <Figure className="is-main" title={perennialOnly ? `How ${data.district}'s climate suits each fruit tree` : `When to sow in ${data.district}`}
          sub={perennialOnly ? 'Same every month: planted once, they live through the whole year here.' : 'Each cell: sowing in that month, judged on the temperature over the whole crop season.'}
          source={src}
          cols={['Crop', ...MONTHS]} rows={rows.map((c) => [cropLabel(c), ...c.irrigated.map((s) => `${Math.round(s * 100)}%`)])}>
          <Calendar data={data} rows={rows} month={month} />
          <p className="viz-legend">
            <span><i className="viz-key crop-key is-good" />Best</span>
            <span><i className="viz-key crop-key is-fair" />Suitable</span>
            <span><i className="viz-key crop-key is-poor" />Does not suit</span>
            <span><i className="viz-key crop-key is-season" />Official kharif / rabi sowing month</span>
            <span><i className="viz-key crop-key is-rain" />Rain alone can carry it</span>
            {rows.some((c) => c.localWindow) && <span><i className="viz-key crop-key is-local" />Local sowing window (Gujarat sources)</span>}
            {rows.some((c) => c.lifespan === 'perennial') && <span>Rows the same every month: planted once, for years</span>}
          </p>
        </Figure>
        <Figure title="Days from sowing to harvest" sub="The range across varieties worldwide; Indian varieties sit near the short end." source="FAO ECOCROP"
          cols={['Crop', 'Fewest days', 'Most days']} rows={rows.filter((c) => c.cycleDays && c.lifespan !== 'perennial').map((c) => [c.names.en, c.cycleDays[0], c.cycleDays[1]])}>
          <Durations rows={rows} />
        </Figure>
        <Figure title={`Temperature each crop likes, against ${data.district}`} sub={`Thick: grows best. Thin: survives. Amber: this district's months, ${Math.min(...data.tavgC)} to ${Math.max(...data.tavgC)} °C. Line: ${MONTH_NAMES[month]}.`}
          source="FAO ECOCROP; IMD gridded temperature normals"
          cols={['Crop', 'Best °C', 'Survives °C']} rows={rows.map((c) => [c.names.en, `${c.tempOptC[0]}-${c.tempOptC[1]}`, `${c.tempAbsC[0]}-${c.tempAbsC[1]}`])}>
          <TempFit data={data} rows={rows} month={month} />
        </Figure>
      </div>
      <p className="viz-source crop-note">
        Seed rate, spacing and varieties differ by state and variety and are not charted here: the phone gives general guidance, to confirm with your KVK or the Kisan Call Centre, 1800-180-1551.
        Ask the phone too: &ldquo;bhindi kab boyen?&rdquo;, &ldquo;kaunsi fasal lagaun?&rdquo;.
      </p>
    </div>
  );
}
