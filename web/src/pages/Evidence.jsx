import { useRef } from 'react';
import { gsap, useGSAP, revealHeadings, reducedMotion } from '../motion/motion.js';
import TimeMachine from '../TimeMachine.jsx';
import { Cta } from './shared.jsx';
import Reading from '../Reading.jsx';

// Severe false starts (15+ dry days after the sowing rain), share of the last 30 monsoons.
// IMD gridded rainfall 1996–2025, analysed in server/scripts/build-imd.py.
const DISTRICTS = [
  ['Jamnagar', 46], ['Porbandar', 44], ['Rajkot', 36], ['Amreli', 34], ['Junagadh', 32],
  ['Surendranagar', 31], ['Bhavnagar', 29], ['India median', 9],
];

export default function Evidence({ onDemo }) {
  const root = useRef(null);
  const still = reducedMotion();

  useGSAP(() => {
    revealHeadings(root.current);
    if (still) return;
    gsap.from('.dist-fill', {
      scaleX: 0, transformOrigin: '0 50%', ease: 'none', stagger: 0.06,
      scrollTrigger: { trigger: '.districts', start: 'top 80%', end: 'bottom 55%', scrub: 0.5 },
    });
    gsap.from('.sat-fill', {
      scaleY: 0, transformOrigin: '50% 100%', ease: 'power3.out', duration: 1.2, stagger: 0.25,
      scrollTrigger: { trigger: '.sat-bars', start: 'top 80%', once: true },
    });
    gsap.from('.grid-box', {
      strokeDashoffset: 1, ease: 'none', stagger: 0.3,
      scrollTrigger: { trigger: '.precision-svg', start: 'top 80%', end: 'bottom 50%', scrub: 0.5 },
    });
  }, { scope: root });

  return (
    <div ref={root} className={`page evidence${still ? ' is-static' : ''}`}>
      <header className="page-head wrap">
        <h1 data-reveal>The evidence</h1>
        <p className="lede">
          Every number on this site comes from public data; the demo farmer and his neighbours&rsquo; reports are simulated. We analysed 125 years of India Meteorological Department
          rainfall for false starts in all 696 districts. Here is what it shows.
        </p>
      </header>

      <section className="districts wrap" aria-labelledby="d-title">
        <div className="split">
          <div>
            <h2 id="d-title" data-reveal>Saurashtra starts falsely far more than India</h2>
            <p className="body-lg">
              Share of the last 30 monsoons with 15 or more dry days right after the sowing rain. Every Saurashtra
              district sits at three to five times the national median.
            </p>
            <p className="source">IMD 0.25° gridded rainfall, 1996 to 2025.</p>
          </div>
          <div className="dist-chart" role="img" aria-label={DISTRICTS.map(([n, v]) => `${n} ${v}%`).join(', ')}>
            {DISTRICTS.map(([name, v]) => (
              <div key={name} className={`dist-row${name === 'Amreli' ? ' is-home' : ''}${name === 'India median' ? ' is-median' : ''}`}>
                <span className="dist-name">{name}</span>
                <span className="dist-bar"><span className="dist-fill" style={{ width: `${(v / 50) * 100}%` }} /></span>
                <span className="dist-val"><Reading value={v} unit="%" /></span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="satellites wrap" aria-labelledby="s-title">
        <div className="split">
          <div className="sat-bars" role="img" aria-label="Amreli, 16 June 2025: IMD gauges 173.6 mm, NASA satellite estimate 193.6 mm, NASA MERRA-2 weather model 87.2 mm">
            <div className="sat-col"><span className="sat-val"><Reading value="173.6" unit="mm" /></span><span className="sat-bar"><span className="sat-fill is-gauge" style={{ height: `${(173.6 / 193.6) * 100}%` }} /></span><span className="sat-name">Gauges</span></div>
            <div className="sat-col"><span className="sat-val"><Reading value="193.6" unit="mm" /></span><span className="sat-bar"><span className="sat-fill is-sat" style={{ height: '100%' }} /></span><span className="sat-name">Satellite</span></div>
            <div className="sat-col"><span className="sat-val"><Reading value="87.2" unit="mm" /></span><span className="sat-bar"><span className="sat-fill is-model" style={{ height: `${(87.2 / 193.6) * 100}%` }} /></span><span className="sat-name">Model</span></div>
          </div>
          <div>
            <h2 id="s-title" data-reveal>One storm, three answers</h2>
            <p className="body-lg">
              On 16 June 2025 a storm hit Amreli. IMD&rsquo;s rain gauges caught 173.6 mm, NASA&rsquo;s satellite estimate
              said 193.6 mm, and NASA&rsquo;s MERRA-2 weather model said 87.2 mm. Each sees a grid box, not a field.
            </p>
          </div>
        </div>
      </section>

      <section className="precision wrap" aria-labelledby="p-title">
        <div className="split">
          <div>
            <h2 id="p-title" data-reveal>The farmer sees his own field</h2>
            <p className="body-lg">
              Satellites and IMD see a box about 27 km wide. Weather models see 9 to 25 km. MEGHNAAD pins each report to
              the farmer&rsquo;s own village, among 279,102 villages and towns across India.
            </p>
          </div>
          <svg className="precision-svg" viewBox="0 0 300 300" role="img" aria-label="A 27 km grid box, a 9 km model cell inside it, and one village inside that">
            <rect className="grid-box is-27" x="10" y="10" width="280" height="280" pathLength="1" />
            <rect className="grid-box is-9" x="150" y="60" width="93" height="93" pathLength="1" />
            <circle className="grid-box is-village" cx="200" cy="104" r="9" pathLength="1" />
            <text x="18" y="32" className="grid-label">27 km satellite and IMD cell</text>
            <text x="156" y="174" className="grid-label">9 km model cell</text>
            <text x="214" y="100" className="grid-label is-strong">Chital</text>
          </svg>
        </div>
      </section>

      <section className="replay wrap" aria-labelledby="r-title">
        <h2 id="r-title" data-reveal>Replay June 2015</h2>
        <p className="body-lg">Drag through the days. No forecast was available when farmers sowed; with a correct 10-day forecast, MEGHNAAD would have said wait.</p>
        <div className="replay-panel"><TimeMachine active jumpToken={0} /></div>
      </section>

      <Cta line="See it decide, live" onDemo={onDemo} next={{ href: '#/', label: 'Back to the story' }} />
    </div>
  );
}
