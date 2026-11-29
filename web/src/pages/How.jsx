import { useMemo, useRef } from 'react';
import { gsap, useGSAP, revealHeadings, reducedMotion } from '../motion/motion.js';
import { Model3D, Cta } from './shared.jsx';
import Reading from '../Reading.jsx';

/** 40 forecast runs over 15 days: about 70% stay dry, the rest catch rain. An illustration of an ensemble. */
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

/** Ramesh's report in the middle, neighbours within 10 km around it, one report flagged as fake. */
function CrowdSketch() {
  const pts = [[-62, -30, 22], [48, -52, 28], [70, 24, 19], [-30, 58, 31], [-80, 40, 12], [20, 70, 25]];
  return (
    <svg className="crowd" viewBox="-120 -110 240 220" role="img" aria-label="Simulated neighbouring reports within 10 km, one fake report ignored">
      <circle r="100" className="crowd-ring" />
      <circle r="50" className="crowd-ring is-inner" />
      {pts.map(([x, y, mm]) => <circle key={`${x}${y}`} cx={x} cy={y} r={4 + mm / 6} className="crowd-pt" />)}
      <circle cx="88" cy="-14" r="16" className="crowd-fake" />
      <circle r="9" className="crowd-me" />
      <text x="0" y="-104" textAnchor="middle" className="ens-label">10 km</text>
    </svg>
  );
}

const AGENTS = [
  {
    id: 'satellite', name: 'Satellite', reads: 'NASA GPM IMERG rain, through NASA POWER',
    says: 'NASA’s satellite saw about 127 mm over Chital, which matches the farmer’s 120 mm.',
    figure: '127 mm', role: 'What space saw over that spot.',
  },
  {
    id: 'physics', name: 'Physics', reads: '133 runs of ECMWF, ECMWF AIFS and NOAA GFS, plus a soil-water model',
    says: 'Live, it counts how many of 133 forecast runs show a 10-day dry spell. For a past day with no forecast, it reads history: 67% of the last 30 monsoons.',
    figure: '67%', role: 'What the next 15 days probably hold.',
  },
  {
    id: 'crowd', name: 'Crowd', reads: 'Reports from neighbouring farmers within 10 km',
    says: '9 simulated neighbours (from IMD gauges) within 10 km reported about 156 mm. Report trusted; one impossible report nearby ignored.',
    figure: '156 mm', role: 'Whether this report agrees with the village around it. It flags reports that disagree with the neighbours.',
  },
  {
    id: 'folk', name: 'Folk', reads: 'Sayings of Ghagh and Bhadli, the folk weather poets of north India and Gujarat',
    says: 'Matches a traditional saying to the conditions, and recites it only when the science agrees.',
    figure: null, role: 'The knowledge farmers already trust.',
  },
  {
    id: 'referee', name: 'Referee', reads: 'All four agents, weighed in code',
    says: 'Ramesh bhai, mitti mein achhi nami hai, moongfali bo sakte ho. Par dhyan rahe: pichhle tees saal mein 67 pratishat baar pehli baarish ke baad das din sookha pada.',
    figure: 'Sow, with a warning', role: 'One decision, with the dry-spell risk and a source for every number.',
  },
];

const SOURCES = [
  ['Satellite rain', 'NASA POWER (GPM IMERG, MERRA-2)', 'Daily since 2015'],
  ['15-day forecast', 'Open-Meteo Ensemble: ECMWF IFS, AIFS, GFS', '133 runs'],
  ['Soil and evaporation', 'Open-Meteo Forecast, SoilGrids', '13 villages'],
  ['Weather history', 'Open-Meteo ERA5 archive', '2010 to 2026'],
  ['False starts', 'IMD 0.25° gridded rainfall', '1901 to 2025, 696 districts'],
  ['Villages', 'DataMeet village boundaries, Census 2001', '18,797 in Gujarat'],
];

const FALLBACKS = [
  ['Speech to text', 'Sarvam Saaras', 'Chrome’s own speech recognition'],
  ['Spoken voice', 'Sarvam Bulbul', 'The browser’s voice'],
  ['Sentences', 'An LLM rewrites the numbers', 'Fill-in templates'],
  ['No internet', 'Live data', 'Data cached inside the app'],
];

function AgentVisual({ agent, dark, webgl }) {
  if (agent.id === 'satellite') return <Model3D name="satellite" dark={dark} webgl={webgl} className="model-view agent-model" />;
  if (agent.id === 'referee') return <Model3D name="gauge" dark={dark} webgl={webgl} className="model-view agent-model" />;
  if (agent.id === 'physics') return <EnsembleSketch />;
  if (agent.id === 'crowd') return <CrowdSketch />;
  return <p className="folk-mark" lang="hi" aria-hidden="true">घाघ <span>भड्डरी</span></p>;
}

export default function How({ dark, webgl, onDemo }) {
  const root = useRef(null);
  const still = reducedMotion();
  const gallery = useRef(null);
  const jumpTo = (i) => {
    const st = gallery.current;
    if (!st) {
      root.current?.querySelectorAll('.agent-panel')[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const y = st.start + ((st.end - st.start) * i) / (AGENTS.length - 1);
    if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1.2 });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };

  useGSAP(() => {
    revealHeadings(root.current);
    if (still) return;
    const track = root.current.querySelector('.agents-track');
    const distance = () => track.scrollWidth - window.innerWidth;
    const marks = root.current.querySelectorAll('.agent-index button');
    const tween = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: '.agents', start: 'top top', end: () => `+=${distance()}`, scrub: 0.6, pin: true, invalidateOnRefresh: true,
        // come to rest on one agent, never between two
        snap: { snapTo: 1 / (marks.length - 1), duration: { min: 0.2, max: 0.5 }, delay: 0.08, ease: 'power1.inOut' },
        onUpdate: (st) => {
          const i = Math.round(st.progress * (marks.length - 1));
          marks.forEach((m, k) => m.setAttribute('aria-current', k === i ? 'true' : 'false'));
        },
      },
    });
    gallery.current = tween.scrollTrigger;
    gsap.from('.src-row', { y: 24, opacity: 0, stagger: 0.07, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.src-table', start: 'top 80%', once: true } });
    gsap.from('.fb-row', { y: 24, opacity: 0, stagger: 0.08, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: '.fallbacks', start: 'top 80%', once: true } });
  }, { scope: root });

  return (
    <div ref={root} className={`page how${still ? ' is-static' : ''}`}>
      <header className="page-head wrap">
        <h1 data-reveal>How MEGHNAAD decides</h1>
        <p className="lede">
          Five agents meet after every report. Code computes every number from real data. A language model only
          rewords the sentences, and a reworded line that changes a number is thrown out.
        </p>
      </header>

      <section className="agents" aria-label="The five agents of the Megh Sabha">
        <nav className="agent-index" aria-label="Jump to an agent">
          {AGENTS.map((a, i) => (
            <button key={a.id} type="button" aria-current={i === 0 ? 'true' : 'false'} onClick={() => jumpTo(i)}>
              <span>{i + 1}</span> {a.name}
            </button>
          ))}
        </nav>
        <div className="agents-track">
          {AGENTS.map((a, i) => (
            <article key={a.id} className={`agent-panel agent-${a.id}`}>
              <div className="agent-visual"><AgentVisual agent={a} dark={dark} webgl={webgl} /></div>
              <div className="agent-text">
                <p className="step-count">{i + 1} of {AGENTS.length}</p>
                <h2>{a.name}</h2>
                <p className="agent-role">{a.role}</p>
                <p className="agent-says" lang={a.id === 'referee' ? 'hi' : undefined}>{a.says}</p>
                <p className="agent-reads"><span>Reads</span> {a.reads}</p>
                {a.figure && <p className={`agent-figure is-${a.id}${a.id === 'referee' ? ' is-go' : ''}`}>{a.id === 'referee' ? a.figure : <Reading value={a.figure} />}</p>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="sourcing wrap" aria-labelledby="src-title">
        <h2 id="src-title" data-reveal>Every number keeps its source</h2>
        <p className="body-lg">In the console, click any number and it shows where it came from. These are the sources behind them, all free and keyless.</p>
        <div className="src-table" role="table" aria-label="Data sources">
          {SOURCES.map(([what, src, span]) => (
            <div key={what} className="src-row" role="row">
              <span role="cell" className="src-what">{what}</span>
              <span role="cell" className="src-src">{src}</span>
              <span role="cell" className="src-span">{span}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="fallbacks wrap" aria-labelledby="fb-title">
        <h2 id="fb-title" data-reveal>It works with no keys at all</h2>
        <p className="body-lg">Run it with one command and no accounts. Paid services only make it sound better.</p>
        <div className="fb-table" role="table" aria-label="What each key adds, and what runs without it">
          <div className="fb-row fb-head" role="row">
            <span role="columnheader">Job</span><span role="columnheader">With a key</span><span role="columnheader">Without one</span>
          </div>
          {FALLBACKS.map(([job, withKey, without]) => (
            <div key={job} className="fb-row" role="row">
              <span role="cell" className="fb-job">{job}</span><span role="cell">{withKey}</span><span role="cell" className="fb-without">{without}</span>
            </div>
          ))}
        </div>
      </section>

      <Cta line="Watch the council meet" onDemo={onDemo} next={{ href: '#/evidence', label: 'Next: the evidence' }} />
    </div>
  );
}
