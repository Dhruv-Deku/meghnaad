import { useEffect, useRef } from 'react';
import { useKit } from '../kit.js';
import { gsap, useGSAP, heroProgress, reducedMotion } from '../motion/motion.js';
import StatesMap from './StatesMap.jsx';
import { PrimaryButton, SiteFooter } from './Site.jsx';
import { Globe3D } from './shared.jsx';

// From orbit to the village: why a farmer's report sees what a satellite cannot. Each caption lands with its grid
// on the globe (Stage.jsx: IMD 0.25°, then a forecast model's 0.1°, then rain on Chital).
const ORBIT = [
  { tag: 'IMD 0.25° gridded rainfall', big: 'Satellites see a 27 km box', small: 'IMD and NASA rain grids come in cells about 27 km wide. Chital is one blue square.' },
  { tag: 'ECMWF 0.1° · GFS 0.25°', big: 'Forecast models see 9 to 25 km', small: 'On 38% of rainy days, a spot 15 km away gets over a quarter more or less rain.' },
  { tag: 'Ramesh, 25 June 2015', big: 'MEGHNAAD sees the village', small: 'Chital, Amreli district. The farmer is the sensor.' },
];
const GRID_AT = [[0.5, 'IMD 0.25° · 27 km'], [0.66, 'Forecast 0.1° · 9 km'], [0.84, 'One field · the farmer']];

/** A flight readout: where the camera is headed and how wide the view is, read from the globe each frame. */
function OrbitHud() {
  const view = useRef(null);
  const grid = useRef(null);
  useEffect(() => {
    let raf = 0;
    let lastView = '';
    let lastGrid = '';
    const tick = () => {
      const km = heroProgress.viewKm;
      const v = km ? `${(km > 2000 ? Math.round(km / 100) * 100 : Math.round(km / 10) * 10).toLocaleString('en-IN')} km` : '—';
      const g = GRID_AT.reduce((s, [at, label]) => (heroProgress.value >= at ? label : s), '—');
      if (view.current && v !== lastView) { view.current.textContent = v; lastView = v; }
      if (grid.current && g !== lastGrid) { grid.current.textContent = g; lastGrid = g; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <dl className="orbit-hud" aria-hidden="true">
      <div><dt>Target</dt><dd>Chital, Amreli</dd></div>
      <div><dt>Position</dt><dd>21.74° N · 71.23° E</dd></div>
      <div><dt>View</dt><dd ref={view}>—</dd></div>
      <div><dt>Rain grid</dt><dd ref={grid}>—</dd></div>
    </dl>
  );
}

// IMD daily rain at Amreli, 22 June to 22 July 2015 (GET /api/timemachine): sown on 26 June, then 27 dry days.
const JUNE_2015 = [3.1, 11.6, 42.1, 123.1, ...Array(27).fill(0)];
const SOW_INDEX = 4;

/** The phone in the hero: one call from the 25 June 2015 replay, as the app shows it. */
function CallScreenStill() {
  return (
    <div className="phone" role="img" aria-label="MEGHNAAD on a phone: Ramesh reports two hours of heavy rain, MEGHNAAD reads back 120 mm at Chital, and advises sowing with a dry-spell warning">
      <div className="phone__bar">
        <span className="phone__who">Ramesh’s phone</span>
        <span className="phone__where">Chital, Amreli</span>
      </div>
      <div className="phone__chat" data-ly-steps="800" data-ly-hold="2600">
        <p className="bubble bubble--farmer" lang="hi-Latn" data-step>Do ghante moosladhaar hui. Khet mein paani bhar gaya.</p>
        <div className="readback" data-step>
          <p className="readback__label">Rain report, read back</p>
          <dl className="readback__rows">
            <div><dt>Rain</dt><dd className="reading">120 <small>mm</small></dd></div>
            <div><dt>Over</dt><dd>2 hours</dd></div>
            <div><dt>Field</dt><dd>Standing water</dd></div>
          </dl>
          <p className="readback__ok">Ramesh: <span lang="hi-Latn">“Haan, sahi hai.”</span></p>
        </div>
        <div className="verdict" data-step>
          <p className="verdict__word">Sow, with a warning</p>
          <p className="verdict__why">67% of the last 30 monsoons had a 10-day dry spell after the first rain.</p>
        </div>
      </div>
    </div>
  );
}

const AGENTS = [
  { name: 'Satellite', title: 'Reads NASA’s rain over the village', figure: '127', unit: 'mm', line: 'NASA GPM IMERG over Chital; Ramesh said 120.', tone: 'sat' },
  { name: 'Crowd', title: 'Checks the report against neighbours', figure: '156', unit: 'mm', line: 'Median of 10 reports within 10 km.', tone: 'rain' },
  { name: 'Physics', title: 'Weighs the next 15 days', figure: '67', unit: '%', line: 'Past monsoons with a 10-day dry spell after the first rain.', tone: 'wait' },
  { name: 'Folk', title: 'Recites the saying that fits', figure: 'घाघ', unit: '', line: 'Spoken only when the science agrees.', tone: 'folk' },
];

export default function Home({ dark, webgl, onDemo }) {
  const root = useRef(null);
  useKit(root);
  const still = reducedMotion();

  // The Earth flies in from orbit to Chital while the section is pinned, and the three captions trade places.
  useGSAP(() => {
    if (still) { heroProgress.value = 0.45; return; }
    heroProgress.value = 0;
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: '.orbit', start: 'top top', end: '+=240%', scrub: 0.6, pin: true,
        onUpdate: (s) => { heroProgress.value = s.progress; },
      },
    });
    tl.to('.orbit-intro', { autoAlpha: 0, y: -60, ease: 'power1.in', duration: 0.16 }, 0.06)
      .to('.orbit-cue', { autoAlpha: 0, duration: 0.04 }, 0)
      .fromTo('.orbit-hud', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.08 }, 0.18);
    // Each caption arrives with its grid on the globe: 0.5 IMD, 0.66 the forecast model, 0.84 the village.
    const caps = gsap.utils.toArray('.orbit-cap');
    caps.forEach((c, i) => {
      const at = [0.5, 0.66, 0.84][i];
      tl.fromTo(c, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.05, ease: 'power2.out' }, at);
      if (i < caps.length - 1) tl.to(c, { autoAlpha: 0, y: -40, duration: 0.04, ease: 'power2.in' }, at + 0.11);
    });
    tl.to({}, { duration: 0.04 }, 0.96);
  }, { scope: root });

  return (
    <>
      <main id="main" tabIndex={-1} ref={root} className="page home">
      <section className={`orbit${still ? ' is-static' : ''}`} id="orbit" aria-labelledby="orbit-h">
        <div className="orbit-stage" aria-hidden="true">
          <Globe3D dark={dark} space webgl={webgl} progress={heroProgress} />
        </div>
        <div className="orbit-intro wrap">
          <div className="section-head">
            <p className="orbit-kicker">From orbit to one field in Amreli</p>
            <h2 id="orbit-h">
              <span className="orbit-line">Satellites see clouds.</span>{' '}
              <span className="orbit-line orbit-line--rain">MEGHNAAD hears the rain.</span>
            </h2>
            <p className="t-lead orbit-lead">
              A farmer’s voice, in Hindi, Gujarati or 21 other languages, turned into millimetres on the map. Scroll to fly in.
            </p>
          </div>
        </div>
        {!still && <OrbitHud />}
        <div className="orbit-caps wrap">
          {ORBIT.map((c) => (
            <p key={c.big} className="orbit-cap">
              <span className="orbit-cap__tag">{c.tag}</span>
              <span className="orbit-cap__big">{c.big}</span>
              <span className="orbit-cap__small">{c.small}</span>
            </p>
          ))}
        </div>
        {!still && <p className="orbit-cue" aria-hidden="true"><span>Scroll</span><i /></p>}
      </section>

      <section className="hero hero--split" data-enter aria-labelledby="hero-h">
        <div className="wrap">
          <div className="hero-text grid hero__grid">
            <div className="hero__text span-5">
              <p className="hero__kicker"><span className="dot" aria-hidden="true" />23 Indian languages, 121 crops</p>
              <h1 id="hero-h">Sowing advice by voice for rain-fed farmers</h1>
              <p className="hero__lead">
                A farmer says what the rain did, in Hindi, Gujarati or 21 other languages. MEGHNAAD checks satellites, forecasts
                and neighbours, then says sow now or wait.
              </p>
              <div className="btn-row">
                <PrimaryButton />
                <button type="button" className="btn btn--secondary" onClick={onDemo}>Watch the demo</button>
              </div>
            </div>
            <div className="hero__media span-6 start-7 hero-phone">
              <CallScreenStill />
              <div className="ly-float">
                <div className="ly-float__row"><span className="ly-live">Replay</span><span>25 June 2015</span></div>
                <div className="ly-float__title">123 mm fell on Amreli in a day</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="false-starts" aria-labelledby="fs-h">
        <div className="wrap grid fs">
          <div className="span-5">
            <div className="section-head">
              <h2 id="fs-h">One Amreli monsoon in three starts falsely</h2>
            </div>
            <p className="t-lead fs-lead">
              After the first good rain, farmers sow. If 15 or more dry days follow, the seed dies in the soil and they pay to sow again.
            </p>
            <dl className="facts-row">
              <div><dt>Amreli, last 30 monsoons</dt><dd className="t-stat reading">34%</dd></div>
              <div><dt>India’s median district</dt><dd className="t-stat reading">9%</dd></div>
              <div><dt>Seed to re-sow an acre of groundnut</dt><dd className="t-stat reading">₹2,700–3,400</dd></div>
            </dl>
          </div>
          <figure className="span-6 start-7 strip-panel" aria-labelledby="strip-h">
            <p className="strip-title" id="strip-h">Amreli, 22 June to 22 July 2015</p>
            <div
              className="strip"
              role="img"
              aria-label="Daily rain at Amreli from 22 June 2015: 42 mm on 24 June and 123 mm on 25 June. Farmers sowed on 26 June and 27 dry days followed."
            >
              <div className="strip-days" aria-hidden="true">
                {JUNE_2015.map((mm, i) => (
                  <span key={i} className={`strip-day${i >= SOW_INDEX ? ' is-dry' : ''}${i === SOW_INDEX ? ' is-sow' : ''}`}>
                    <span className="strip-rain" style={{ height: `${Math.max(2, (mm / 123.1) * 100)}%` }} />
                  </span>
                ))}
              </div>
              <div className="strip-notes" aria-hidden="true">
                <span className="strip-note">165 mm in two days</span>
                <span className="strip-note is-sow">Sowed 26 June</span>
                <span className="strip-note is-dry">27 dry days</span>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className="section" id="states" data-big-scene aria-labelledby="st-h">
        <StatesMap
          dark={dark}
          webgl={webgl}
          head={(
            <div className="section-head">
              <h2 id="st-h">False starts across India’s 36 states and UTs</h2>
              <p className="t-lead muted">
                Each state rises by the share of its 1996–2025 monsoons that started falsely. Tamil Nadu leads because its main
                rains come from October to December.
              </p>
            </div>
          )}
        />
      </section>

      <section className="section ground-inverse" id="sabha" data-moment="line-carries-colour" data-moment-opts='{"from": "base"}' aria-labelledby="sabha-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="sabha-h">MEGHNAAD’s five agents check every report</h2>
            <p className="t-lead muted measure">
              Code computes each number from public data and keeps its source. A language model may only reword the sentences.
            </p>
          </div>
          <ul className="grid agents-row">
            {AGENTS.map((a) => (
              <li key={a.name} className={`span-3 agent is-${a.tone}`}>
                <p className="t-label agent__name">{a.name}</p>
                <p className="agent__figure" lang={a.unit ? undefined : 'hi'}>
                  {a.unit ? <span className="reading">{a.figure}<small>{a.unit}</small></span> : a.figure}
                </p>
                <p className="t-card agent__title">{a.title}</p>
                <p className="agent__line">{a.line}</p>
              </li>
            ))}
          </ul>
          <div className="referee">
            <div className="referee__head">
              <p className="t-label agent__name">Referee</p>
              <p className="referee__verdict">Sow, with a warning</p>
            </div>
            <blockquote className="referee__said" lang="hi-Latn">
              “Ramesh bhai, mitti mein achhi nami hai, moongfali bo sakte ho. Par dhyan rahe: pichhle tees saal mein 67 pratishat baar
              pehli baarish ke baad das din sookha pada.”
            </blockquote>
          </div>
        </div>
      </section>

      </main>
      <SiteFooter
        line="The live console runs with no keys and no account"
        sub="Replay Amreli on 25 June 2015, or ask about today’s weather in your own village."
      />
    </>
  );
}
