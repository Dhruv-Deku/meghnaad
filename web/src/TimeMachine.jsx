import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { getTimeMachine, getSeries, getNdvi, postSabha } from './api.js';
import { friendlyError } from './errors.js';
import { notifyError } from './notify.js';
import { FARMER } from './farmer.js';
import {
  sowIndex, seedDiedDate, dayVerdict, chartScales, summaryText, formatDay,
  seriesByDate, wetterShare, ndviCompare, stormLine, rainAfter,
} from './timeMachine.js';

const W = 520;
const H = 200;
const PAD = { top: 26, right: 58, bottom: 30, left: 40 };
const SM_MAX = 0.5; // m³/m³: the satellite soil-moisture axis runs 0 to 0.5

/**
 * The plot's size in CSS pixels, read from the chart's rendered width, so one unit of the drawing is one pixel and
 * its 12px labels stay 12px: a fixed 520-unit drawing scaled them to 6px on a phone and 25px on a wide screen.
 * Without ResizeObserver (tests) it keeps the 520 x 200 drawing.
 */
function usePlotSize() {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState({ w: W, h: H });
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const total = Math.round(entry.contentRect.width);
      if (!total) return;
      const w = Math.max(200, total - PAD.left - PAD.right);
      const h = Math.round(Math.min(360, Math.max(150, w * 0.36)));
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}

function Chart({ tm, index, sat }) {
  const days = tm.days;
  const [plotRef, { w: W, h: H }] = usePlotSize();
  const satMax = Math.max(0, ...days.map((d) => sat?.get(d.date)?.rainMm ?? 0));
  const s = useMemo(() => chartScales(tm, { width: W, height: H, extraMax: satMax }), [tm, satMax, W, H]);
  const sow = tm.falseStart?.sowDate;
  const died = seedDiedDate(tm);
  const barW = Math.max(6, Math.min(22, s.dayWidth * 0.7));
  // Measured topsoil moisture (ESA CCI) when the satellite series has it; MEGHNAAD's soil bucket otherwise.
  const smDays = days.filter((d) => sat?.get(d.date)?.sm != null);
  const useSat = smDays.length > days.length / 3;
  const ySm = (v) => H - Math.min(1, Math.max(0, v / SM_MAX)) * H;
  const line = useSat
    ? smDays.map((d, i) => `${i ? 'L' : 'M'}${s.x(d.date).toFixed(1)},${ySm(sat.get(d.date).sm).toFixed(1)}`).join(' ')
    : days.map((d, i) => `${i ? 'L' : 'M'}${s.x(d.date).toFixed(1)},${s.ySoil(d.soil).toFixed(1)}`).join(' ');
  const storm = tm.storm?.closest?.slice(0, 10);
  const sel = days[index];

  return (
    <svg
      ref={plotRef}
      className="tm-chart"
      viewBox={`${-PAD.left} ${-PAD.top} ${W + PAD.left + PAD.right} ${H + PAD.top + PAD.bottom}`}
      role="img"
      aria-label={summaryText(tm)}
    >
      {sow && died && <rect className="tm-dry" x={s.x(sow)} y={0} width={Math.max(0, s.x(died) - s.x(sow))} height={H} />}
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line className="tm-grid" x1={0} x2={W} y1={H - f * H} y2={H - f * H} />
          <text className="tm-axis" x={-8} y={H - f * H + 4} textAnchor="end">{Math.round(f * s.rainMax)}</text>
          <text className="tm-axis tm-axis-soil" x={W + 8} y={H - f * H + 4}>
            {useSat ? (f * SM_MAX).toFixed(2) : `${Math.round(f * 100)}%`}
          </text>
        </g>
      ))}
      {useSat && <text className="tm-axis tm-axis-soil" x={W + 8} y={-14}>m³/m³</text>}
      {days.map((d, i) => (
        <rect
          key={d.date}
          className={`tm-bar ${i === index ? 'is-selected' : ''}`}
          x={s.x(d.date) - barW / 2}
          y={s.yRain(d.rainMm)}
          width={barW}
          height={Math.max(0, H - s.yRain(d.rainMm))}
        />
      ))}
      {sat && days.map((d) => {
        const mm = sat.get(d.date)?.rainMm;
        if (!mm) return null;
        return <rect key={`sat-${d.date}`} className="tm-sat" x={s.x(d.date) - barW / 2} y={s.yRain(mm)} width={barW} height={Math.max(0, H - s.yRain(mm))} />;
      })}
      <path className="tm-soil" d={line} />
      {(useSat ? smDays : days).map((d) => (
        <circle key={`s-${d.date}`} className="tm-soil-dot" cx={s.x(d.date)} cy={useSat ? ySm(sat.get(d.date).sm) : s.ySoil(d.soil)} r={3} />
      ))}
      {storm && storm >= days[0].date && (
        <g className="tm-storm"><title>{stormLine(tm.storm)}</title><path d={`M${s.x(storm) - 5},${-12} l5,8 l5,-8 z`} /></g>
      )}
      {sow && (
        <g className="tm-marker">
          <line x1={s.x(sow)} x2={s.x(sow)} y1={-14} y2={H} />
          <text x={s.x(sow) + 6} y={-6}>Sowed here</text>
        </g>
      )}
      {died && (
        <g className="tm-marker tm-marker-died">
          <line x1={s.x(died)} x2={s.x(died)} y1={-14} y2={H} />
          {/* on a narrow chart the two labels would meet above it, so this one goes inside the dry spell */}
          <text x={s.x(died) - 6} y={sow && s.x(died) - s.x(sow) < 170 ? 16 : -6} textAnchor="end">Seed died</text>
        </g>
      )}
      {sel && <line className="tm-cursor" x1={s.x(sel.date)} x2={s.x(sel.date)} y1={0} y2={H} />}
      <text className="tm-axis" x={0} y={H + 22}>{formatDay(days[0].date, true)}</text>
      <text className="tm-axis" x={W} y={H + 22} textAnchor="end">{formatDay(died && died > days[days.length - 1].date ? died : days[days.length - 1].date, true)}</text>
    </svg>
  );
}

/** May to October greenness: this year (ink) against the other years' average (dashed). */
function NdviStrip({ ndvi, year }) {
  const { points, julyPct } = useMemo(() => ndviCompare(ndvi, year), [ndvi, year]);
  if (points.length < 4) return null;
  const w = W;
  const h = 70;
  const t0 = Date.parse(`${year}-05-01`);
  const t1 = Date.parse(`${year}-10-31`);
  const max = Math.max(...points.map((p) => Math.max(p.value, p.avg))) * 1.05;
  const x = (iso) => ((Date.parse(iso) - t0) / (t1 - t0)) * w;
  const y = (v) => h - (v / max) * h;
  const path = (key) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const words = julyPct == null ? '' : julyPct < 0 ? `${-julyPct}% less green than usual` : `${julyPct}% greener than usual`;
  return (
    <figure className="tm-ndvi">
      <figcaption>
        Greenness around Amreli, {year} against the 2000-2025 average{words ? `: July was ${words}` : ''}
      </figcaption>
      <svg viewBox={`-4 -4 ${w + 8} ${h + 22}`} role="img" aria-label={`Crop greenness ${year}${words ? `, July ${words}` : ''}`}>
        <path className="tm-ndvi-avg" d={path('avg')} />
        <path className="tm-ndvi-year" d={path('value')} />
        <text className="tm-axis" x={0} y={h + 16}>May</text>
        <text className="tm-axis" x={w} y={h + 16} textAnchor="end">Oct</text>
      </svg>
      <p className="tm-source">NASA MODIS NDVI, every 16 days</p>
    </figure>
  );
}

function Controls({ index, last, setIndex, playing, setPlaying, valueText }) {
  return (
    <div className="tm-controls">
      <button
        type="button"
        className="tm-play"
        aria-pressed={playing}
        onClick={() => {
          if (!playing && index >= last) setIndex(0);
          setPlaying((p) => !p);
        }}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" /></svg>
        )}
        <span>{playing ? 'Pause' : 'Play'}</span>
      </button>
      <button type="button" className="tm-step" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} aria-label="Previous day">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <label className="tm-slider">
        <span className="sr-only">Day</span>
        <input type="range" min={0} max={last} step={1} value={index} aria-valuetext={valueText} onChange={(e) => setIndex(Number(e.target.value))} />
      </label>
      <button type="button" className="tm-step" onClick={() => setIndex((i) => Math.min(last, i + 1))} disabled={index === last} aria-label="Next day">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
}

function usePlay(playing, setPlaying, index, setIndex, last) {
  useEffect(() => {
    if (!playing) return undefined;
    if (index >= last) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), 800);
    return () => clearTimeout(t);
  }, [playing, index, last, setIndex, setPlaying]);
}

const sabhaFor = (date) => postSabha({ farmerId: FARMER.id, crop: 'groundnut', question: 'sow', date }, { allowMock: false });

/**
 * The June 2015 false start (GET /api/timemachine): IMD rain bars with the satellite's rain as teal
 * outlines, satellite topsoil moisture on the right axis, the storm, "Sowed here" and "Seed died", a day
 * slider with what MEGHNAAD would have said, the Physics agent's "wetter than" share on two days, and
 * a greenness strip. Loads when first opened; a new `jumpToken` jumps back to the sowing day.
 */
function Replay2015({ active, jumpToken, compact = false }) {
  const [tm, setTm] = useState(null);
  const [sat, setSat] = useState(null);
  const [ndvi, setNdvi] = useState(null);
  const [shares, setShares] = useState(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(null);
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    if (!active || requested) return;
    setRequested(true);
    getTimeMachine()
      .then((data) => {
        setTm(data);
        setIndex(Math.max(0, sowIndex(data)));
      })
      .catch((err) => {
        setError(friendlyError(err));
        notifyError(friendlyError(err), () => { setError(null); setRequested(false); });
      });
    // The extras never block the replay: each one simply doesn't show if it fails.
    getSeries({ district: 'Amreli', year: 2015 }).then((s) => setSat(seriesByDate(s))).catch(() => {});
    getNdvi().then(setNdvi).catch(() => {});
    Promise.all([sabhaFor('2015-06-25'), sabhaFor('2015-07-10')])
      .then(([a, b]) => setShares([wetterShare(a), wetterShare(b)]))
      .catch(() => {});
  }, [active, requested]);

  // Run Demo: play the story from four days before sowing, through the rain and the dry spell.
  useEffect(() => {
    if (!tm || !jumpToken) return;
    setIndex(Math.max(0, sowIndex(tm) - 4));
    setPlaying(true);
  }, [jumpToken, tm]);

  const last = (tm?.days?.length ?? 1) - 1;
  usePlay(playing, setPlaying, index, setIndex, last);

  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { setError(null); setRequested(false); }}>Try again</button>
      </div>
    );
  }
  if (!tm) return active ? <div className="proof-skeleton" role="status" aria-label="Loading June 2015"><span /><span /><span /></div> : null;
  if (!tm.days?.length) return <p className="empty">No past days to replay.</p>;

  const day = tm.days[index];
  const verdict = dayVerdict(tm, index);
  const satDay = sat?.get(day.date);
  const valueText = `${formatDay(day.date)}, ${day.rainMm ?? 0} mm`;
  const [june, july] = shares ?? [];

  return (
    <div className="tm">
      {!compact && <p className="panel-sub">{summaryText(tm)}</p>}

      {!compact && <div className={`tm-verdict ${verdict.falseStart ? 'is-wait' : ''}`} aria-live="polite">
        {verdict.falseStart ? (
          <>
            <p className="tm-verdict-main">{verdict.text}</p>
            <p className="tm-verdict-sub">{tm.falseStart.dryDays} dry days followed. The seed died in the soil.</p>
          </>
        ) : (
          <p className="tm-verdict-day">{verdict.text}</p>
        )}
      </div>}

      <Chart tm={tm} index={index} sat={sat} />

      <div className="tm-legend">
        <span><i className="lg lg-bar" /> Rain, IMD gauges (mm)</span>
        {sat && <span><i className="lg lg-sat" /> Rain, NASA satellite</span>}
        <span><i className="lg lg-soil" /> {sat ? 'Topsoil moisture, ESA satellite' : 'Soil moisture'}</span>
        <span><i className="lg lg-dry" /> Dry spell after sowing</span>
      </div>

      <Controls index={index} last={last} setIndex={setIndex} playing={playing} setPlaying={setPlaying} valueText={valueText} />

      {!compact && <dl className="tm-day">
        <div><dt>Day</dt><dd>{formatDay(day.date)}</dd></div>
        <div><dt>Rain, IMD</dt><dd>{day.rainMm ?? '—'} mm</dd></div>
        {satDay && <div><dt>Rain, satellite</dt><dd>{satDay.rainMm ?? '—'} mm</dd></div>}
        {satDay?.sm != null
          ? <div><dt>Topsoil, satellite</dt><dd>{satDay.sm} m³/m³</dd></div>
          : <div><dt>Soil moisture</dt><dd>{day.soil == null ? '—' : `${Math.round(day.soil * 100)}%`}</dd></div>}
      </dl>}

      {!compact && (june || july || tm.storm) && (
        <ul className="tm-notes">
          {tm.storm && <li>{stormLine(tm.storm)}.</li>}
          {june && <li>25 June: topsoil wetter than {june.pct}% of the previous {june.years} years at that week.</li>}
          {july && <li>10 July: wetter than only {july.pct}%.</li>}
        </ul>
      )}

      {!compact && ndvi && <NdviStrip ndvi={ndvi} year={2015} />}
    </div>
  );
}

/** The 22 May 2025 replay: the satellite's daily rain, the day MEGHNAAD said wait, and the forecasts made that day. */
function Season2025({ active, date = '2025-05-22' }) {
  const [series, setSeries] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [plotRef, plot] = usePlotSize();

  useEffect(() => {
    if (!active || series) return;
    getSeries({ district: 'Amreli', year: 2025 })
      .then((s) => {
        const keep = s.dates.map((d, i) => [d, i]).filter(([d]) => d <= '2025-07-15');
        const cut = { ...s, dates: keep.map(([d]) => d), rainMm: keep.map(([, i]) => s.rainMm[i]) };
        setSeries(cut);
        setIndex(Math.max(0, cut.dates.indexOf(date)));
      })
      .catch((err) => {
        setError(friendlyError(err));
        notifyError(friendlyError(err), () => setError(null));
      });
    sabhaFor(date).then((d) => setForecast(d?.referee?.forecastThen ?? null)).catch(() => {});
  }, [active, series, date, error]);

  const last = (series?.dates?.length ?? 1) - 1;
  usePlay(playing, setPlaying, index, setIndex, last);

  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => setError(null)}>Try again</button>
      </div>
    );
  }
  if (!series) return active ? <div className="proof-skeleton" role="status" aria-label="Loading May 2025"><span /><span /><span /></div> : null;

  const max = Math.max(20, Math.ceil(Math.max(...series.rainMm.map((v) => v ?? 0)) / 20) * 20);
  const { w: W, h: H } = plot;
  const step = W / Math.max(1, series.dates.length - 1);
  const xi = (i) => i * step;
  const y = (mm) => H - ((mm ?? 0) / max) * H;
  const at = series.dates.indexOf(date);
  const satWeek = rainAfter(series, date, 7);
  const ecmwf = forecast?.ecmwf_ifs025?.weekMm;
  const gfs = forecast?.gfs_seamless?.weekMm;
  const sel = series.dates[index];

  return (
    <div className="tm">
      <p className="panel-sub">
        Amreli, 22 May 2025: a pre-monsoon shower. {ecmwf != null && gfs != null ? `The forecasts made that day said ${ecmwf} mm (ECMWF) and ${gfs} mm (GFS) for the week. ` : ''}
        MEGHNAAD said wait: groundnut goes in with the monsoon in June. IMD's gauges then recorded no rain for 15 days;
        NASA's satellite estimated {satWeek} mm for that week.
      </p>
      <svg ref={plotRef} className="tm-chart" viewBox={`${-PAD.left} ${-PAD.top} ${W + PAD.left + PAD.right} ${H + PAD.top + PAD.bottom}`} role="img"
        aria-label={`Daily satellite rain around Amreli, May to July 2025. ${satWeek} mm estimated in the week after 22 May.`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="tm-grid" x1={0} x2={W} y1={H - f * H} y2={H - f * H} />
            <text className="tm-axis" x={-8} y={H - f * H + 4} textAnchor="end">{Math.round(f * max)}</text>
          </g>
        ))}
        {series.dates.map((d, i) => (
          <rect key={d} className={`tm-bar tm-bar-sat ${i === index ? 'is-selected' : ''}`} x={xi(i) - 2} y={y(series.rainMm[i])} width={4} height={Math.max(0, H - y(series.rainMm[i]))} />
        ))}
        {at >= 0 && (
          <g className="tm-marker">
            <line x1={xi(at)} x2={xi(at)} y1={-14} y2={H} />
            <text x={xi(at) + 6} y={-6}>MEGHNAAD said wait</text>
          </g>
        )}
        <line className="tm-cursor" x1={xi(index)} x2={xi(index)} y1={0} y2={H} />
        <text className="tm-axis" x={0} y={H + 22}>{formatDay(series.dates[0], true)}</text>
        <text className="tm-axis" x={W} y={H + 22} textAnchor="end">{formatDay(series.dates[last], true)}</text>
      </svg>
      <div className="tm-legend">
        <span><i className="lg lg-sat lg-fill" /> Rain, NASA satellite estimate (mm)</span>
      </div>
      <Controls index={index} last={last} setIndex={setIndex} playing={playing} setPlaying={setPlaying}
        valueText={`${formatDay(sel)}, ${series.rainMm[index] ?? 0} mm`} />
      <dl className="tm-day">
        <div><dt>Day</dt><dd>{formatDay(sel)}</dd></div>
        <div><dt>Rain, satellite</dt><dd>{series.rainMm[index] ?? '—'} mm</dd></div>
      </dl>
    </div>
  );
}

/** compact: the chart, its key and the player only, for the story pages (the console shows the day's numbers and notes). */
export default function TimeMachine({ active, jumpToken = 0, year = 2015, compact = false }) {
  return year === 2025 ? <Season2025 active={active} /> : <Replay2015 active={active} jumpToken={jumpToken} compact={compact} />;
}
