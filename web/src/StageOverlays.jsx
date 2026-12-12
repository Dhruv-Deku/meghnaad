// The finale's big-screen moments: what one false start burns, Beat the Sabha, and where it is raining now.
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { getSeedCost, getVote, openVote, revealVote, getRainingNow, onServerEvent } from './stageApi.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

function Sources({ items }) {
  if (!items?.length) return null;
  return (
    <p className="ov-sources">
      Sources:{' '}
      {items.map((s, i) => (
        <span key={s.url ?? s.name}>
          {i > 0 && ' · '}
          {s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}
        </span>
      ))}
    </p>
  );
}

function Shell({ label, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="ov-backdrop" role="dialog" aria-modal="true" aria-label={label}>
      <div className={`ov-card${wide ? ' is-wide' : ''}`}>
        <button type="button" className="ov-close" onClick={onClose} aria-label={`Close ${label}`}>×</button>
        {children}
      </div>
    </div>
  );
}

/** A QR code for a link on this server, drawn as SVG. */
export function QR({ path, label }) {
  const [svg, setSvg] = useState('');
  const url = `${window.location.origin}/${path}`; // the phone pages live at the root: /#/vote, whatever page the screen is on
  useEffect(() => {
    let alive = true;
    QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#1c1d1a', light: '#fffdf8' } })
      .then((s) => { if (alive) setSvg(s); })
      .catch(() => {});
    return () => { alive = false; };
  }, [url]);
  return (
    <figure className="ov-qr">
      {/* The SVG is generated here from our own URL, never from user input. */}
      <div className="ov-qr-code" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>{label}<br /><span className="ov-url">{url}</span></figcaption>
    </figure>
  );
}

/**
 * "Join the rain network", beside the map while real reports are shown: scan to report from a smartphone, or give
 * missed calls from any phone (1 light, 2 heavy, 3 very heavy). A neighbour's "haan" turns a drop green.
 */
export function JoinNetwork({ number, line = false }) {
  // The last keypad-phone call the line heard: what was said and what the caller was told (never the number).
  const [call, setCall] = useState(null);
  useEffect(() => onServerEvent('call', (e) => { if (!e.phase || e.phase === 'answer') setCall(e); }), []);
  return (
    <aside className="join-net" aria-label="Join the rain network">
      <QR path="#/r" label="Scan: did it rain at your place?" />
      {number && line && (
        <p className="join-net-call">
          Any phone, even a keypad one: call <strong>{number}</strong>
          <span>Press 1 light · 2 heavy · 3 very heavy, or press nothing and speak: a report or a question</span>
        </p>
      )}
      {number && !line && (
        <p className="join-net-call">
          Any phone: missed call <strong>{number}</strong>
          <span>1 ring light · 2 heavy · 3 very heavy. First SMS: GAON &lt;your village&gt;</span>
        </p>
      )}
      {call && (
        <div className="join-net-heard" aria-live="polite">
          <p><span>A keypad phone{call.village ? ` in ${call.village}` : ''} said</span>“{call.heard}”</p>
          <p><span>It heard back</span>{call.answer}</p>
        </div>
      )}
      <p className="join-net-key"><span className="dot is-blue" /> report <span className="dot is-green" /> confirmed by a neighbour</p>
    </aside>
  );
}

export function SeedBag({ onClose }) {
  const [s, setS] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { getSeedCost().then(setS).catch((e) => setErr(e.message)); }, []);
  const bags = s ? Math.floor(s.kgPerAcre) : 0;
  const half = s ? s.kgPerAcre - bags >= 0.25 : false;      // 40.5 kg: 40 squares and half of one
  const habit = s?.firstRainHabit?.years;
  return (
    <Shell label="What a false start burns" onClose={onClose} wide>
      <p className="ov-kicker">One false start, one acre of groundnut</p>
      {err && <p className="ov-error">Could not load the seed figures: {err}</p>}
      {s && (
        <>
          <h2 className="ov-title"><span className="ov-big">{s.kgPerAcre} kg</span> of seed, at least <span className="ov-big">{inr(s.rsPerAcre)}</span></h2>
          <div className="seed-grid" role="img" aria-label={`${s?.kgPerAcre} kg of seed, one square for each kilogram`}>
            {Array.from({ length: bags }, (_, i) => <span key={i} className="seed-bag" style={{ animationDelay: `${i * 35}ms` }} />)}
            {half && <span className="seed-bag is-half" style={{ animationDelay: `${bags * 35}ms` }} />}
          </div>
          <p className="ov-note">Each square is 1 kg of seed pods. If the rain stops after sowing, all of it dries in the soil.</p>
          {habit && (
            <p className="ov-line">
              Farmers who sow on the first big rain lost their seed in <b>{habit['2024']?.seedLostPct}%</b> of seasons in 2024
              and <b>{habit['2025']?.seedLostPct}%</b> in 2025 ({habit['2025']?.farmerSeasons} farmer-seasons a year, IMD rain).
            </p>
          )}
          <p className="ov-note">{s.notes.join(' ')}</p>
          <Sources items={[...s.sources, ...(s.firstRainHabit?.source ? [{ name: `Backtest: ${s.firstRainHabit.source}` }] : [])]} />
        </>
      )}
    </Shell>
  );
}

const ADVICE = { wait: 'WAIT', sow: 'SOW', too_dry: 'WAIT: SOIL TOO DRY' };

/** fresh: the stage asked for a new vote, so open one unless a round is still taking votes. */
export function VotePanel({ fresh = false, onClose, onError }) {
  const [v, setV] = useState(null);
  useEffect(() => {
    let alive = true;
    getVote()
      .then((cur) => (fresh && (!cur.round || cur.round.revealed) ? openVote() : cur))
      .then((x) => { if (alive) setV(x); })
      .catch((e) => onError?.(`Vote: ${e.message}`));
    const off = onServerEvent('vote', (x) => { if (alive) setV(x); });
    return () => { alive = false; off(); };
  }, [fresh, onError]);
  const reveal = () => revealVote().then(setV).catch((e) => onError?.(`Vote: ${e.message}`));
  const r = v?.round;
  const total = r ? r.tally.sow + r.tally.wait : 0;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
  return (
    <Shell label="Beat the Sabha" onClose={onClose} wide>
      <p className="ov-kicker">Beat the Sabha · a real day, real rain</p>
      {!r && <p className="ov-note">{fresh ? 'Opening the vote…' : 'No vote is open. Say “beat the Sabha” to start one.'}</p>}
      {r && (
        <div className="vote-layout">
          <div>
            <h2 className="ov-title">{r.question.text}</h2>
            <div className="vote-bars" aria-live="polite">
              {['sow', 'wait'].map((c) => (
                <div key={c} className={`vote-bar is-${c}`}>
                  <span className="vote-label">{c === 'sow' ? 'Sow' : 'Wait'}</span>
                  <span className="vote-track"><span className="vote-fill" style={{ width: `${pct(r.tally[c])}%` }} /></span>
                  <span className="vote-count">{r.tally[c]}</span>
                </div>
              ))}
              <p className="ov-note">
                {total} {total === 1 ? 'phone has' : 'phones have'} voted.
                {!r.revealed && <> <button type="button" className="btn-quiet" onClick={reveal}>Show the answer</button></>}
              </p>
            </div>
            {r.revealed && r.outcome && (
              <div className="vote-reveal">
                <p className="ov-line"><b>What happened:</b> {r.outcome.text}</p>
                {r.outcome.storm && <p className="ov-note">{r.outcome.storm}</p>}
                <p className="ov-line">
                  <b>MEGHNAAD:</b> <span className={`vote-verdict is-${r.outcome.meghnaad}`}>{ADVICE[r.outcome.meghnaad] ?? r.outcome.meghnaad}</span>
                  {total > 0 && <> · the room said sow {pct(r.tally.sow)}%</>}
                </p>
                <p className="ov-note">{r.outcome.meghnaadNote}</p>
              </div>
            )}
            <p className="ov-sources">Rain: {r.source}</p>
          </div>
          {!r.revealed && <QR path="#/vote" label="Scan to vote" />}
        </div>
      )}
    </Shell>
  );
}

const mm = (x) => (x == null ? '–' : `${x} mm`);

export function RainingNow({ onClose, onPick, onError, placesRef }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let alive = true;
    getRainingNow().then((x) => { if (alive) setD(x); }).catch((e) => onError?.(`Raining now: ${e.message}`));
    return () => { alive = false; };
  }, [onError]);
  const list = d ? (d.places.length ? d.places : d.soon ?? []) : [];
  const soon = d && !d.places.length;
  // The stage's "pick number two" reads the same list that is on screen.
  if (placesRef) placesRef.current = list;
  const when = useRef(new Date());
  return (
    <Shell label="Where it is raining now" onClose={onClose} wide>
      <p className="ov-kicker">Live · {when.current.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} IST</p>
      <h2 className="ov-title">{!d ? 'Checking this month’s rainy districts…' : soon ? 'Dry today. Rain is due tomorrow here:' : 'Where it is raining in India today'}</h2>
      {d && !d.live && <p className="ov-error">{d.error ?? 'Live rain is not available right now.'}</p>}
      {d?.live && !list.length && <p className="ov-note">No rain today or tomorrow in the {d.belt.districts} districts checked.</p>}
      {list.length > 0 && (
        <ol className="rain-list">
          {list.map((p) => (
            <li key={p.district}>
              <button type="button" className="rain-item" onClick={() => onPick(p)}>
                <span className="rain-name">{p.district}{p.state ? `, ${p.state}` : ''}</span>
                <span className="rain-nums">
                  {soon ? <>tomorrow {mm(p.tomorrowMm)}</> : <>today {mm(p.todayMm)} · yesterday {mm(p.yesterdayMm)}{p.nowMm > 0 && <b> · raining now</b>}</>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {d && <p className="ov-note">Checked {d.checked ?? 0} districts where {d.belt.rule}. Say “pick number one” to ask the Megh Sabha there.</p>}
      {d && <p className="ov-sources">Rain: {d.source}. Districts: IMD normals 1991-2020, geoBoundaries.</p>}
    </Shell>
  );
}

// The bottle gauge on the stage table: the reading fills a bottle on screen, then the drop lands on the map.
const GAUGE_INNER = { x: 46, y: 40, w: 108, h: 300 };      // the water column inside the drawn bottle

export function GaugeReading({ report, readBack, error, onDone }) {
  const mm = report?.rainMm ?? null;
  const top = Math.max(50, Math.ceil(((mm ?? 0) + 10) / 10) * 10);   // the scale's top mark, in mm
  const [level, setLevel] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const fill = setTimeout(() => setLevel(mm ?? 0), 200);
    const close = setTimeout(() => done.current?.(), mm == null ? 7000 : 5200);
    return () => { clearTimeout(fill); clearTimeout(close); };
  }, [mm]);
  const y = (v) => GAUGE_INNER.y + GAUGE_INNER.h * (1 - v / top);
  const ticks = Array.from({ length: top / 5 + 1 }, (_, i) => i * 5);
  return (
    <Shell label="Bottle gauge reading" onClose={() => done.current?.()} wide>
      <p className="ov-kicker">The bottle gauge · water depth = rain that fell</p>
      <div className="gauge-layout">
        <svg className="gauge-svg" viewBox="0 0 240 380" role="img" aria-label={mm == null ? 'Bottle gauge, reading not clear' : `Bottle gauge filled to ${mm} mm`}>
          <path className="gauge-glass" d={`M${GAUGE_INNER.x} 20 L${GAUGE_INNER.x} ${GAUGE_INNER.y + GAUGE_INNER.h} Q${GAUGE_INNER.x} 356 ${GAUGE_INNER.x + 14} 356 L${GAUGE_INNER.x + GAUGE_INNER.w - 14} 356 Q${GAUGE_INNER.x + GAUGE_INNER.w} 356 ${GAUGE_INNER.x + GAUGE_INNER.w} ${GAUGE_INNER.y + GAUGE_INNER.h} L${GAUGE_INNER.x + GAUGE_INNER.w} 20`} />
          <path className="gauge-funnel" d={`M${GAUGE_INNER.x} 20 L${GAUGE_INNER.x + 40} 62 M${GAUGE_INNER.x + GAUGE_INNER.w} 20 L${GAUGE_INNER.x + GAUGE_INNER.w - 40} 62`} />
          <rect className="gauge-water" x={GAUGE_INNER.x + 2} y={GAUGE_INNER.y} width={GAUGE_INNER.w - 4} height={GAUGE_INNER.h}
            style={{ transform: `scaleY(${level / top})` }} />
          {ticks.map((v) => (
            <g key={v}>
              <line className={v % 10 ? 'gauge-tick' : 'gauge-tick is-major'} x1={GAUGE_INNER.x + GAUGE_INNER.w} x2={GAUGE_INNER.x + GAUGE_INNER.w + (v % 10 ? 8 : 16)} y1={y(v)} y2={y(v)} />
              {v % 10 === 0 && <text className="gauge-label" x={GAUGE_INNER.x + GAUGE_INNER.w + 22} y={y(v) + 4}>{v / 10}</text>}
            </g>
          ))}
        </svg>
        <div>
          {error && <p className="ov-error">{error}</p>}
          {!error && mm == null && <p className="ov-error">MEGHNAAD could not read the gauge. Say it like: “bottle mein 3 nishaan”.</p>}
          {mm != null && (
            <>
              <p className="gauge-big">{mm} mm</p>
              <p className="ov-line">{mm / 10} {mm === 10 ? 'mark' : 'marks'} on the bottle. Each mark is 10 mm of rain.</p>
              {readBack && <p className="ov-note">{readBack.replace(/\s*(sahi hai|is that right)\?\s*$/i, '')}</p>}
              <p className="ov-line">Landing on the map at <b>{report.village}</b>, then the Megh Sabha decides.</p>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}
