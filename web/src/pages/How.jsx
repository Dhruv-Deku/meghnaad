import { useMemo, useRef } from 'react';
import { useKit } from '../kit.js';
import { PrimaryButton, SiteFooter } from './Site.jsx';

/** 40 forecast runs over 15 days: about 70% stay dry, the rest catch rain. A sketch of an ensemble. */
function EnsembleSketch() {
  const lines = useMemo(() => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 40 }, (_, k) => {
      const wet = k % 10 >= 7;
      let y = 0;
      const pts = [];
      for (let d = 0; d <= 15; d++) {
        if (wet && d > 3 + (k % 5)) y += rnd() * 9;
        else y += rnd() * (0.4 + (k % 7) * 0.35);
        pts.push(`${(d / 15) * 300},${150 - Math.min(140, y)}`);
      }
      return { wet, d: `M${pts.join(' L')}` };
    });
  }, []);
  return (
    <svg className="ensemble" viewBox="-10 -6 320 170" role="img" aria-label="Forecast runs over 15 days: most stay dry, a few bring rain">
      <line x1="0" y1="150" x2="300" y2="150" className="ens-axis" />
      {lines.map((l, i) => <path key={i} d={l.d} className={l.wet ? 'ens-wet' : 'ens-dry'} />)}
      <text x="0" y="166" className="ens-label">Today</text>
      <text x="300" y="166" className="ens-label" textAnchor="end">15 days</text>
    </svg>
  );
}

/** Ramesh's report in the middle, neighbours within 10 km around it, one report flagged as impossible. */
function CrowdSketch() {
  const pts = [[-62, -30, 22], [48, -52, 28], [70, 24, 19], [-30, 58, 31], [-80, 40, 12], [20, 70, 25], [-12, -78, 18], [84, -40, 15], [-90, -6, 24], [40, 50, 21]];
  return (
    <svg className="crowd" viewBox="-120 -110 240 220" role="img" aria-label="Ten neighbouring reports within 10 km; one impossible report ignored">
      <circle r="100" className="crowd-ring" />
      <circle r="50" className="crowd-ring is-inner" />
      {pts.map(([x, y, mm]) => <circle key={`${x}${y}`} cx={x} cy={y} r={4 + mm / 6} className="crowd-pt" />)}
      <circle cx="96" cy="10" r="14" className="crowd-fake" />
      <circle r="9" className="crowd-me" />
      <text x="0" y="-104" textAnchor="middle" className="ens-label">10 km</text>
    </svg>
  );
}

const AGENTS = [
  {
    id: 'satellite', name: 'Satellite', title: 'Reads the rain seen from space', figure: '127', unit: 'mm',
    line: 'NASA’s satellite saw about 127 mm over Chital; Ramesh said about 120.', reads: 'NASA GPM IMERG, through NASA POWER',
  },
  {
    id: 'physics', name: 'Physics', title: 'Counts dry spells in the forecast', figure: '67', unit: '%',
    line: 'Live, it counts how many of 133 forecast runs show a 10-day dry spell. For 2015 it reads history.', reads: 'ECMWF IFS and AIFS, NOAA GFS; a soil-water model',
  },
  {
    id: 'crowd', name: 'Crowd', title: 'Checks the report against neighbours', figure: '156', unit: 'mm',
    line: 'Median of 10 reports within 10 km. One impossible report nearby is ignored.', reads: 'Farmer reports within 10 km (demo: simulated from IMD gauges)',
  },
  {
    id: 'folk', name: 'Folk', title: 'Recites a saying when it fits', figure: null,
    line: 'Matches a Ghagh or Bhadli couplet to the conditions and speaks it only when the science agrees.', reads: 'Sayings of Ghagh and Bhadli, scored on the Proof page',
  },
  {
    id: 'referee', name: 'Referee', title: 'Gives one decision with its risk', figure: null,
    line: '“Moongfali bo sakte ho. Par dhyan rahe: 67 pratishat baar das din sookha pada.”', reads: 'All four agents, weighed in code',
  },
];

/** What the satellite saw against what Ramesh said, on one scale. */
function SatelliteSketch() {
  const bar = (x, mm, cls, label) => (
    <g>
      <rect x={x} y={150 - mm} width="64" height={mm} rx="4" className={cls} />
      <text x={x + 32} y={142 - mm} textAnchor="middle" className="sk-value">{mm}</text>
      <text x={x + 32} y="166" textAnchor="middle" className="ens-label">{label}</text>
    </g>
  );
  return (
    <svg className="sketch" viewBox="0 0 320 170" role="img" aria-label="Satellite 127 mm against Ramesh's 120 mm">
      <line x1="40" y1="150" x2="280" y2="150" className="ens-axis" />
      {bar(80, 127, 'sk-sat', 'Satellite')}
      {bar(176, 120, 'sk-farmer', 'Ramesh')}
    </svg>
  );
}

/** Four agents feed one referee, which gives one decision. */
function RefereeSketch() {
  const ins = ['Satellite', 'Physics', 'Crowd', 'Folk'];
  return (
    <svg className="sketch" viewBox="0 0 320 170" role="img" aria-label="Satellite, Physics, Crowd and Folk feed the referee, which says sow with a warning">
      {ins.map((n, i) => {
        const y = 22 + i * 40;
        return (
          <g key={n}>
            <path d={`M86 ${y} C 130 ${y}, 130 85, 160 85`} className="sk-line" />
            <text x="78" y={y + 4} textAnchor="end" className="ens-label">{n}</text>
            <circle cx="86" cy={y} r="3.5" className="sk-node" />
          </g>
        );
      })}
      <circle cx="172" cy="85" r="12" className="sk-hub" />
      <path d="M184 85 L224 85" className="sk-line" />
      <text x="230" y="81" className="sk-value">Sow,</text>
      <text x="230" y="98" className="ens-label">with a warning</text>
    </svg>
  );
}

function AgentPicture({ id }) {
  if (id === 'satellite') return <SatelliteSketch />;
  if (id === 'referee') return <RefereeSketch />;
  if (id === 'physics') return <EnsembleSketch />;
  if (id === 'crowd') return <CrowdSketch />;
  return <p className="folk-glyph" lang="hi" aria-hidden="true"><span>घाघ<small>भड्डरी</small></span></p>;
}

function AgentCard({ a, span }) {
  return (
    <li className={`card agent-card ${span}`}>
      <div className="agent-card__pic"><AgentPicture id={a.id} /></div>
      <p className="t-label">{a.name}</p>
      {a.figure && <p className="agent-card__figure reading">{a.figure}<small>{a.unit}</small></p>}
      {a.id === 'referee' && <p className="verdict-pill">Sow, with a warning</p>}
      <h3>{a.title}</h3>
      <p lang={a.id === 'referee' ? 'hi-Latn' : undefined}>{a.line}</p>
      <p className="agent-card__reads">{a.reads}</p>
    </li>
  );
}

const UNITS = [
  ['moosladhaar', 'A downpour', 'about 60 mm an hour'],
  ['tez', 'Heavy rain', 'about 30 mm an hour'],
  ['bitta', 'A hand-span of wet soil', 'about 20 cm of wet soil'],
  ['2 inch', 'Two inches', '51 mm'],
  ['5 baje se 7 baje tak', 'From five to seven', '2 hours'],
  ['ole gire', 'Hail fell', 'the crop-insurance rule: report on 14447 within 72 hours'],
];

// Rain words the parser reads (server/parser/lexicon.js), from a downpour to a drizzle.
const RAIN_WORDS = ['moosladhaar', 'dhodhmaar', 'baadal phata', 'tez', 'zordar', 'bhari', 'rimjhim', 'phuhaar', 'bauchhar', 'boondabandi', 'jharmar', 'bitta'];

const SOURCES = [
  ['Satellite rain', 'NASA POWER (GPM IMERG, MERRA-2)', 'daily since 2015'],
  ['15-day forecast', 'Open-Meteo Ensemble: ECMWF IFS, AIFS, GFS', '133 runs'],
  ['Soil and evaporation', 'Open-Meteo Forecast, ISRIC SoilGrids', '13 villages'],
  ['Weather history', 'Open-Meteo ERA5 archive', '2010 to 2026'],
  ['False starts', 'IMD 0.25° gridded rainfall', '1901 to 2025, 696 districts'],
  ['Villages', 'DataMeet boundaries, OpenStreetMap places', '279,102 across India'],
];

/** Six free sources feed the Megh Sabha; it answers sow now or wait. */
function SourcesDiagram() {
  return (
    <svg className="sources-svg" viewBox="0 0 520 420" role="img" aria-label="Six free data sources feed the Megh Sabha, which answers sow now or wait">
      {SOURCES.map(([what], i) => {
        const y = 40 + i * 68;
        return (
          <g key={what}>
            <rect x="0" y={y - 22} width="176" height="44" rx="10" className="sk-box" />
            <text x="16" y={y + 5} className="sk-text">{what}</text>
            <path d={`M176 ${y} C 240 ${y}, 250 210, 300 210`} className="sk-line" />
          </g>
        );
      })}
      <circle cx="326" cy="210" r="26" className="sk-hub" />
      <text x="326" y="258" textAnchor="middle" className="sk-text">Megh Sabha</text>
      <path d="M352 210 C 400 210, 400 150, 440 150" className="sk-line" />
      <path d="M352 210 C 400 210, 400 270, 440 270" className="sk-line" />
      <text x="448" y="155" className="sk-value">Sow now</text>
      <text x="448" y="275" className="sk-value">Wait</text>
    </svg>
  );
}

const FALLBACKS = [
  ['Speech to text', 'Sarvam Saaras', 'Chrome’s own speech recognition'],
  ['Spoken voice', 'Sarvam Bulbul', 'The browser’s voice'],
  ['Sentences the rules can’t place', 'An LLM, from MEGHNAAD’s facts only', 'The helpline answer'],
  ['No internet', 'Live data', 'Data cached inside the app'],
];

export default function How({ onDemo }) {
  const root = useRef(null);
  useKit(root);

  return (
    <>
      <main id="main" tabIndex={-1} ref={root} className="page how">
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <p className="hero__kicker"><span className="dot" aria-hidden="true" />Tested on 54,954 generated farmer sentences</p>
                <h1 id="hero-h">How MEGHNAAD turns a sentence into advice</h1>
                <p className="hero__lead">
                  Word rules sort what a farmer says into a rain report or a question. Five agents weigh the evidence in code, and one
                  sentence goes back in his language.
                </p>
                <div className="btn-row">
                  <PrimaryButton />
                  <button type="button" className="btn btn--secondary" onClick={onDemo}>Watch the demo</button>
                </div>
              </div>
              <div className="hero__media span-6 start-7 hero-frame">
                <div className="parse" role="img" aria-label="The sentence 'Do ghante moosladhaar hui, khet bhar gaya' becomes a report: 120 mm of rain over 2 hours, standing water in the field; MEGHNAAD then asks about the soil">
                  <p className="parse__said" lang="hi-Latn">“Do <mark>ghante</mark> <mark>moosladhaar</mark> hui, <mark>khet bhar gaya</mark>.”</p>
                  <p className="parse__arrow">Read as a rain report</p>
                  <dl className="parse__rows">
                    <div><dt>Over</dt><dd>2 hours</dd></div>
                    <div><dt>Rate, moosladhaar</dt><dd className="reading">60 <small>mm an hour</small></dd></div>
                    <div><dt>Rain</dt><dd className="reading">120 <small>mm</small></dd></div>
                    <div><dt>Field</dt><dd>Standing water</dd></div>
                  </dl>
                  <p className="parse__q">Missing: the soil. MEGHNAAD asks only that, then reads the report back.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section g2" id="agents" aria-labelledby="ag-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="ag-h">The Megh Sabha: MEGHNAAD’s five agents</h2>
                <p className="muted">Code computes every number from real data. A reworded line that changes a number is thrown out.</p>
              </div>
              <ul className="grid agent-cards">
                {AGENTS.slice(0, 3).map((a) => <AgentCard key={a.id} a={a} span="span-4" />)}
              </ul>
            </div>
            <div className="group">
              <ul className="grid agent-cards">
                {AGENTS.slice(3).map((a) => <AgentCard key={a.id} a={a} span="span-6" />)}
              </ul>
            </div>
          </div>
        </section>

        <section className="section" id="units" aria-labelledby="un-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="un-h">Local rain words, read as millimetres</h2>
              <p className="muted">Farmers measure rain in the soil and the hours, not in millimetres. MEGHNAAD converts each word it knows.</p>
            </div>
            <ul className="table-rows">
              <li className="is-head"><span>Word</span><span>What it means</span><span>What MEGHNAAD records</span></li>
              {UNITS.map(([w, m, r]) => (
                <li key={w}><span className="cell-name" lang="hi-Latn">{w}</span><span>{m}</span><span className="cell-meta">{r}</span></li>
              ))}
            </ul>
            <div className="units-row" data-moment="marquee-row" data-moment-opts='{"speed": 32}'>
              <ul className="mo-mq__track" lang="hi-Latn">
                {RAIN_WORDS.map((w) => <li key={w}>{w}</li>)}
              </ul>
            </div>
          </div>
        </section>

        <section className="section" id="sources" aria-labelledby="src-h">
          <div className="wrap grid">
            <div className="span-5">
              <div className="section-head">
                <h2 id="src-h">Where MEGHNAAD’s numbers come from</h2>
                <p className="muted">Every source is free and needs no key. In the console, click any number to see its source.</p>
              </div>
              <ul className="source-rows">
                {SOURCES.map(([what, src, span]) => (
                  <li key={what}><span className="cell-name">{what}</span><span className="cell-meta">{src}, {span}</span></li>
                ))}
              </ul>
            </div>
            <div className="span-6 start-7 strip-panel sources-panel"><SourcesDiagram /></div>
          </div>
        </section>

        <section className="section" id="keys" aria-labelledby="keys-h">
          <div className="wrap grid">
            <div className="span-5">
              <div className="section-head">
                <h2 id="keys-h">Run MEGHNAAD with no keys</h2>
                <p className="muted">One command starts it. Paid services only change how it sounds; without them, this takes over.</p>
              </div>
              <ul className="source-rows">
                {FALLBACKS.map(([job, withKey, without]) => (
                  <li key={job}><span className="cell-name">{job}</span><span className="cell-meta">{withKey} <span aria-hidden="true">→</span><span className="sr-only">, or without a key:</span> <span className="cell-good">{without}</span></span></li>
                ))}
              </ul>
            </div>
            <div className="span-6 start-7 terminal" role="img" aria-label="A terminal: docker compose up --build starts MEGHNAAD on localhost:3000 in keyless mode">
              <p className="terminal__bar">meghnaad</p>
              <pre className="terminal__body"><span className="terminal__in">$ git clone https://github.com/Dhruv-Deku/meghnaad.git</span>{'\n'}<span className="terminal__in">$ cd meghnaad &amp;&amp; docker compose up --build</span>{'\n'}{'\n'}<span className="terminal__out">MEGHNAAD on http://localhost:3000  (keys: none, keyless mode)</span></pre>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter line="Every number in the console opens its source" sub="Pick a village, ask a question, and click any figure in the Megh Sabha’s answer." />
    </>
  );
}
