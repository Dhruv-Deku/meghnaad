import { useEffect, useMemo, useState } from 'react';
import { getTimeMachine } from './api.js';
import { friendlyError } from './errors.js';
import { sowIndex, seedDiedDate, dayVerdict, chartScales, summaryText, formatDay } from './timeMachine.js';

const W = 520;
const H = 200;
const PAD = { top: 26, right: 46, bottom: 30, left: 40 };

function Chart({ tm, index }) {
  const s = useMemo(() => chartScales(tm, { width: W, height: H }), [tm]);
  const days = tm.days;
  const sow = tm.falseStart?.sowDate;
  const died = seedDiedDate(tm);
  const barW = Math.max(6, Math.min(22, s.dayWidth * 0.7));
  const soilPath = days.map((d, i) => `${i ? 'L' : 'M'}${s.x(d.date).toFixed(1)},${s.ySoil(d.soil).toFixed(1)}`).join(' ');
  const sel = days[index];

  return (
    <svg
      className="tm-chart"
      viewBox={`${-PAD.left} ${-PAD.top} ${W + PAD.left + PAD.right} ${H + PAD.top + PAD.bottom}`}
      role="img"
      aria-label={summaryText(tm)}
    >
      {/* the dry spell after sowing */}
      {sow && died && (
        <rect className="tm-dry" x={s.x(sow)} y={0} width={Math.max(0, s.x(died) - s.x(sow))} height={H} />
      )}
      {/* grid + axes: rain mm on the left, soil moisture % on the right */}
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line className="tm-grid" x1={0} x2={W} y1={H - f * H} y2={H - f * H} />
          <text className="tm-axis" x={-8} y={H - f * H + 4} textAnchor="end">{Math.round(f * s.rainMax)}</text>
          <text className="tm-axis tm-axis-soil" x={W + 8} y={H - f * H + 4}>{Math.round(f * 100)}%</text>
        </g>
      ))}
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
      <path className="tm-soil" d={soilPath} />
      {days.map((d) => <circle key={`s-${d.date}`} className="tm-soil-dot" cx={s.x(d.date)} cy={s.ySoil(d.soil)} r={3.5} />)}
      {sow && (
        <g className="tm-marker">
          <line x1={s.x(sow)} x2={s.x(sow)} y1={-14} y2={H} />
          <text x={s.x(sow) + 6} y={-6}>Sowed here</text>
        </g>
      )}
      {died && (
        <g className="tm-marker tm-marker-died">
          <line x1={s.x(died)} x2={s.x(died)} y1={-14} y2={H} />
          <text x={s.x(died) - 6} y={-6} textAnchor="end">Seed died</text>
        </g>
      )}
      {sel && <line className="tm-cursor" x1={s.x(sel.date)} x2={s.x(sel.date)} y1={0} y2={H} />}
      <text className="tm-axis" x={0} y={H + 22}>{formatDay(days[0].date, true)}</text>
      <text className="tm-axis" x={W} y={H + 22} textAnchor="end">{formatDay(died && died > days[days.length - 1].date ? died : days[days.length - 1].date, true)}</text>
    </svg>
  );
}

/**
 * Replay of a real false start (GET /api/timemachine): a day slider over rain bars and the soil line,
 * with "Sowed here" and "Seed died" markers. On the sowing day: "MEGHNAAD would have said: WAIT".
 * Loads only when first opened. A new `jumpToken` jumps back to the sowing day (Run Demo uses it).
 */
export default function TimeMachine({ active, jumpToken = 0 }) {
  const [tm, setTm] = useState(null);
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
      .catch((err) => setError(friendlyError(err)));
  }, [active, requested]);

  useEffect(() => {
    if (tm && jumpToken) setIndex(Math.max(0, sowIndex(tm)));
  }, [jumpToken, tm]);

  // Play steps one day every 0.8 s and stops at the last day.
  useEffect(() => {
    if (!playing || !tm) return undefined;
    const lastDay = (tm.days?.length ?? 1) - 1;
    if (index >= lastDay) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setIndex((i) => Math.min(lastDay, i + 1)), 800);
    return () => clearTimeout(t);
  }, [playing, index, tm]);

  if (error) return <p className="tm-error" role="alert">{error}</p>;
  if (!tm) return <p className="empty">{active ? 'Loading June 2015…' : ''}</p>;
  if (!tm.days?.length) return <p className="empty">No past days to replay.</p>;

  const day = tm.days[index];
  const verdict = dayVerdict(tm, index);
  const last = tm.days.length - 1;
  const valueText = `${formatDay(day.date)}, ${day.rainMm ?? 0} mm`;

  return (
    <div className="tm">
      <p className="panel-sub">{summaryText(tm)}</p>

      <div className={`tm-verdict ${verdict.falseStart ? 'is-wait' : ''}`} aria-live="polite">
        {verdict.falseStart ? (
          <>
            <p className="tm-verdict-main">{verdict.text}</p>
            <p className="tm-verdict-sub">{tm.falseStart.dryDays} dry days followed. The seed died in the soil.</p>
          </>
        ) : (
          <p className="tm-verdict-day">{verdict.text}</p>
        )}
      </div>

      <Chart tm={tm} index={index} />

      <div className="tm-legend">
        <span><i className="lg lg-bar" /> Rain that day (mm)</span>
        <span><i className="lg lg-soil" /> Soil moisture</span>
        <span><i className="lg lg-dry" /> Dry spell after sowing</span>
      </div>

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
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={index}
            aria-valuetext={valueText}
            onChange={(e) => setIndex(Number(e.target.value))}
          />
        </label>
        <button type="button" className="tm-step" onClick={() => setIndex((i) => Math.min(last, i + 1))} disabled={index === last} aria-label="Next day">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>

      <dl className="tm-day">
        <div><dt>Day</dt><dd>{formatDay(day.date)}</dd></div>
        <div><dt>Rain</dt><dd>{day.rainMm ?? '—'} mm</dd></div>
        <div><dt>Soil moisture</dt><dd>{day.soil == null ? '—' : `${Math.round(day.soil * 100)}%`}</dd></div>
      </dl>
    </div>
  );
}
