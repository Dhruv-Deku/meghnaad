import { useEffect, useState } from 'react';
import { getDistrictsCached, getWaterStorage } from './api.js';
import { friendlyError } from './errors.js';
import { notifyError } from './notify.js';
import { NumberChip } from './MeghSabha.jsx';
import Reading from './Reading.jsx';
import { lightningLine } from './pages/Proof.jsx';
import { Bars } from './Bars.jsx';

// P7: every dataset for one district (GET /api/districts and /api/water-storage), one small chart per
// section with its source, numbers as chips that open their source.

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SRC = {
  rain: 'IMD 0.25° gridded rainfall; normals 1991-2020',
  temp: 'IMD 1° gridded temperature, since 1951',
  lightning: 'NASA TRMM LIS climatology, 1998-2013',
  sat: 'NASA GPM IMERG Final V07 against IMD rain gauges, June-September',
};

/** "14 June": the typical onset, counted from 20 May. */
export function onsetDate(daysAfter20May) {
  if (daysAfter20May == null) return null;
  const d = new Date(Date.UTC(2001, 4, 20 + Math.round(daysAfter20May)));
  return `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
}

/** "The satellite over-counts by a median 27%". */
export function satGapWords(medianDiffPct) {
  if (medianDiffPct == null) return '';
  if (medianDiffPct === 0) return 'The satellite and the gauges agree, at the median';
  return `The satellite ${medianDiffPct > 0 ? 'over-counts' : 'under-counts'} by a median ${Math.abs(medianDiffPct)}%`;
}

/** "Rising 2.3 cm a year" / "Falling 6 cm a year". */
export function waterTrendWords(trend) {
  if (trend == null) return '';
  const n = Math.abs(trend) >= 10 ? Math.round(Math.abs(trend)) : Math.round(Math.abs(trend) * 10) / 10;
  return `${trend >= 0 ? 'Rising' : 'Falling'} ${n} cm a year`;
}

const W = 520;

function YearBars({ byYear, normal, driest, wettest }) {
  const years = Object.keys(byYear ?? {}).sort();
  if (!years.length) return null;
  const H = 120;
  const max = Math.max(normal ?? 0, ...years.map((y) => byYear[y] ?? 0)) * 1.1;
  const step = W / years.length;
  const y = (mm) => H - (mm / max) * H;
  return (
    <svg className="dc-chart" viewBox={`0 -18 ${W} ${H + 36}`} role="img" aria-label={`June to September rain by year, ${years[0]} to ${years[years.length - 1]}, against a normal of ${normal} mm`}>
      {years.map((yr, i) => (
        <rect key={yr} className={`dc-bar${yr === String(driest) || yr === String(wettest) ? ' is-marked' : ''}`} x={i * step + 1} y={y(byYear[yr] ?? 0)} width={Math.max(2, step - 2)} height={H - y(byYear[yr] ?? 0)} />
      ))}
      {normal != null && <line className="dc-normal" x1={0} x2={W} y1={y(normal)} y2={y(normal)} />}
      {[driest, wettest].filter(Boolean).map((yr) => {
        const i = years.indexOf(String(yr));
        return i < 0 ? null : <text key={yr} className="dc-mark" x={i * step + step / 2} y={y(byYear[yr]) - 4} textAnchor="middle">{yr}</text>;
      })}
      <text className="dc-axis" x={0} y={H + 14}>{years[0]}</text>
      <text className="dc-axis" x={W} y={H + 14} textAnchor="end">{years[years.length - 1]}</text>
    </svg>
  );
}

function PairedBars({ years }) {
  const ys = Object.keys(years ?? {}).sort();
  if (!ys.length) return null;
  const H = 110;
  const max = Math.max(...ys.flatMap((y) => [years[y].imergMm ?? 0, years[y].imdMm ?? 0])) * 1.05;
  const step = W / ys.length;
  const bw = Math.max(2, step / 2 - 1);
  const y = (mm) => H - ((mm ?? 0) / max) * H;
  return (
    <svg className="dc-chart" viewBox={`0 -6 ${W} ${H + 24}`} role="img" aria-label="Satellite against gauge rain, June to September, by year">
      {ys.map((yr, i) => (
        <g key={yr}>
          <rect className="dc-bar is-sat" x={i * step} y={y(years[yr].imergMm)} width={bw} height={H - y(years[yr].imergMm)} />
          <rect className="dc-bar" x={i * step + bw + 1} y={y(years[yr].imdMm)} width={bw} height={H - y(years[yr].imdMm)} />
        </g>
      ))}
      <text className="dc-axis" x={0} y={H + 14}>{ys[0]}</text>
      <text className="dc-axis" x={W} y={H + 14} textAnchor="end">{ys[ys.length - 1]}</text>
    </svg>
  );
}

function TempBand({ tmax, tmin }) {
  if (!tmax?.length || !tmin?.length) return null;
  const H = 110;
  const lo = Math.floor(Math.min(...tmin) - 2);
  const hi = Math.ceil(Math.max(...tmax) + 2);
  const x = (i) => (i / 11) * W;
  const y = (c) => H - ((c - lo) / (hi - lo)) * H;
  const top = tmax.map((c, i) => `${x(i)},${y(c)}`).join(' ');
  const bottom = tmin.map((c, i) => `${x(i)},${y(c)}`).reverse().join(' ');
  return (
    <svg className="dc-chart" viewBox={`-28 -8 ${W + 36} ${H + 28}`} role="img" aria-label={`Monthly normal highs from ${Math.min(...tmax)} to ${Math.max(...tmax)} °C, lows from ${Math.min(...tmin)} to ${Math.max(...tmin)} °C`}>
      <polygon className="dc-band" points={`${top} ${bottom}`} />
      <polyline className="dc-line" points={top} />
      <polyline className="dc-line is-low" points={tmin.map((c, i) => `${x(i)},${y(c)}`).join(' ')} />
      <text className="dc-axis" x={-6} y={y(hi - 2) + 4} textAnchor="end">{hi - 2}°</text>
      <text className="dc-axis" x={-6} y={y(lo + 2) + 4} textAnchor="end">{lo + 2}°</text>
      {MONTHS.map((m, i) => <text key={i} className="dc-axis" x={x(i)} y={H + 16} textAnchor="middle">{m}</text>)}
    </svg>
  );
}

function WaterLine({ ws }) {
  const pts = (ws?.months ?? []).map((m, i) => [m, ws.seriesCm?.[i]]);
  const vals = pts.map(([, v]) => v).filter((v) => v != null);
  if (vals.length < 3) return null;
  const H = 110;
  const lo = Math.min(...vals, 0);
  const hi = Math.max(...vals, 0);
  const x = (i) => (i / (pts.length - 1)) * W;
  const y = (v) => H - ((v - lo) / (hi - lo || 1)) * H;
  // Break the line across missing months (the 2017-2018 gap between missions).
  let d = '';
  let pen = false;
  pts.forEach(([, v], i) => {
    if (v == null) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  const rising = (ws.trendCmPerYear ?? 0) >= 0;
  return (
    <svg className="dc-chart" viewBox={`0 -6 ${W} ${H + 24}`} role="img" aria-label={`Total water storage since ${pts[0][0]}: ${waterTrendWords(ws.trendCmPerYear)}`}>
      <line className="dc-zero" x1={0} x2={W} y1={y(0)} y2={y(0)} />
      <path className={`dc-water ${rising ? 'is-rising' : 'is-falling'}`} d={d} />
      <text className="dc-axis" x={0} y={H + 14}>{pts[0][0].slice(0, 4)}</text>
      <text className="dc-axis" x={W} y={H + 14} textAnchor="end">{pts[pts.length - 1][0].slice(0, 4)}</text>
    </svg>
  );
}

const chip = (label, value, unit, source) => (value == null ? null : { label, value, unit, source });
const Chips = ({ list }) => <div className="chips">{list.filter(Boolean).map((n) => <NumberChip key={n.label} n={n} />)}</div>;

export default function DistrictCard({ name }) {
  const [rec, setRec] = useState(null);
  const [ws, setWs] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let alive = true;
    setRec(null);
    setWs(null);
    setError(null);
    getDistrictsCached()
      .then((d) => {
        if (!alive) return;
        const r = d?.districts?.find((x) => x.district === name);
        if (r) setRec(r); else setError(`No district data for ${name}.`);
      })
      .catch((err) => {
        if (!alive) return;
        setError(friendlyError(err));
        notifyError(friendlyError(err), () => setAttempt((n) => n + 1));
      });
    getWaterStorage(name).then((w) => alive && setWs(w)).catch(() => {});
    return () => { alive = false; };
  }, [name, attempt]);

  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (!rec) return <div className="proof-skeleton" role="status" aria-label={`Loading ${name}`}><span /><span /><span /></div>;

  const t = rec.temperature ?? {};
  const rd = rec.rainDays ?? {};
  const l = rec.lightning;
  const sv = rec.satelliteVsGauges;
  const byYear = rec.jjasByYear ?? {};

  return (
    <article className="district-card" aria-labelledby="dc-title">
      <h2 id="dc-title" className="panel-title">{rec.district}</h2>
      <p className="vc-where">Every dataset for one district</p>

      <section className="dc-section">
        <h3>Monsoon</h3>
        <YearBars byYear={byYear} normal={rec.jjasNormalMm} driest={rec.driestYear} wettest={rec.wettestYear} />
        <Chips list={[
          chip('June-September normal', rec.jjasNormalMm, 'mm', SRC.rain),
          chip('Year-to-year swing', rec.jjasCvPct, '%', SRC.rain),
          chip(`Driest, ${rec.driestYear}`, byYear[rec.driestYear], 'mm', SRC.rain),
          chip(`Wettest, ${rec.wettestYear}`, byYear[rec.wettestYear], 'mm', SRC.rain),
        ]} />
        <p className="dc-cap">Monthly normals</p>
        {rec.monthlyNormalMm && <Bars values={rec.monthlyNormalMm} labels={MONTHS} peak={rec.monthlyNormalMm.indexOf(Math.max(...rec.monthlyNormalMm))} label={`Monthly normal rain in ${rec.district}`} tone="rain" />}
        <p className="proof-source">{SRC.rain}</p>
      </section>

      <section className="dc-section">
        <h3>False starts</h3>
        <div className="dc-big">
          <p><Reading value={rec.falseStartPct30y} unit="%" /><span>of the last 30 monsoons started falsely</span></p>
          <p><Reading value={rec.severePct30y} unit="%" /><span>started badly enough to kill the seed</span></p>
        </div>
        <Chips list={[
          rec.medianOnsetDaysAfter20May != null && { label: 'Typical onset', value: onsetDate(rec.medianOnsetDaysAfter20May), unit: '', source: SRC.rain },
          chip('Longest monsoon dry spell, median', rd.medianLongestMonsoonDrySpellDays, 'days', SRC.rain),
          chip('Heavy-rain days (64.5 mm+)', rd.heavyDaysPerDecade, 'per decade', SRC.rain),
          chip('Very heavy (115.6 mm+)', rd.veryHeavyDaysPerDecade, 'per decade', SRC.rain),
          chip('Extremely heavy (204.5 mm+)', rd.extremelyHeavyDaysPerDecade, 'per decade', SRC.rain),
          chip('Heavy-rain trend', rd.heavyDaysTrendPerDecade, 'days per decade', SRC.rain),
        ]} />
        <p className="proof-source">{SRC.rain}; a false start is 15 or more dry days right after the sowing rain</p>
      </section>

      {sv?.years && (
        <section className="dc-section">
          <h3>Satellite against gauges</h3>
          <p className="dc-words">{satGapWords(sv.medianDiffPct)} here.</p>
          <PairedBars years={sv.years} />
          <div className="dc-legend"><span><i className="lg lg-sat lg-fill" /> NASA satellite</span><span><i className="lg lg-bar" /> IMD gauges</span></div>
          <p className="proof-source">{SRC.sat}</p>
        </section>
      )}

      <section className="dc-section">
        <h3>Temperature</h3>
        <TempBand tmax={t.tmaxNormalC} tmin={t.tminNormalC} />
        <Chips list={[
          chip('Days at 40 °C or more', t.heatDaysPerYear, 'a year', SRC.temp),
          chip('Nights at 4 °C or less', t.coldNightsPerYear, 'a year', SRC.temp),
          chip('Hottest', t.hottestC, '°C', SRC.temp),
          chip('Coldest', t.coldestC, '°C', SRC.temp),
          chip('Warming since 1951', t.warmingCPerDecade, '°C per decade', SRC.temp),
        ]} />
        <p className="proof-source">{SRC.temp}</p>
      </section>

      {l?.monthlySharePct && (
        <section className="dc-section">
          <h3>Lightning</h3>
          <p className="dc-words">{lightningLine(rec.district, l)}</p>
          <Bars values={l.monthlySharePct} labels={MONTHS} peak={l.monthlySharePct.indexOf(Math.max(...l.monthlySharePct))} label={`Lightning by month in ${rec.district}`} />
          {l.hourlySharePct && <Bars values={l.hourlySharePct} labels={l.hourlySharePct.map((_, h) => (h % 6 === 0 ? String(h) : ''))} peak={l.hourlySharePct.indexOf(Math.max(...l.hourlySharePct))} label={`Lightning by hour in ${rec.district}`} />}
          <Chips list={[
            chip('Flashes', l.flashesPerKm2Year, 'per km² a year', SRC.lightning),
            chip('Rank in India', l.indiaRank, '', SRC.lightning),
          ]} />
          <p className="proof-source">{SRC.lightning}</p>
        </section>
      )}

      {ws && (
        <section className="dc-section">
          <h3>Groundwater</h3>
          <p className="dc-words">{waterTrendWords(ws.trendCmPerYear)} since {ws.months?.[0]?.slice(0, 4)}.</p>
          <WaterLine ws={ws} />
          <Chips list={[
            chip('Trend', ws.trendCmPerYear, 'cm/yr', ws.source),
            chip('Last 12 months', rec.waterStorage?.last12MonthsCm, 'cm', ws.source),
            chip(`Lowest, ${rec.waterStorage?.lowestMonth ?? ''}`, rec.waterStorage?.lowestCm, 'cm', ws.source),
          ]} />
          <p className="proof-source">{ws.note} {ws.source}; {ws.units}.</p>
        </section>
      )}
    </article>
  );
}
