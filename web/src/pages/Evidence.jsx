import { useRef } from 'react';
import { useKit } from '../kit.js';
import TimeMachine from '../TimeMachine.jsx';
import Reading from '../Reading.jsx';
import { PrimaryButton, SiteFooter } from './Site.jsx';

// Severe false starts (15+ dry days after the sowing rain), share of the last 30 monsoons.
// IMD gridded rainfall 1996–2025, analysed in server/scripts/build-imd.py.
const DISTRICTS = [
  ['Jamnagar', 46], ['Porbandar', 44], ['Rajkot', 36], ['Amreli', 34], ['Junagadh', 32],
  ['Surendranagar', 31], ['Bhavnagar', 29], ['India median', 9],
];

export default function Evidence({ onDemo }) {
  const root = useRef(null);
  useKit(root);

  return (
    <>
      <main id="main" tabIndex={-1} ref={root} className="page evidence">
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <p className="hero__kicker"><span className="dot" aria-hidden="true" />696 districts, 1901 to 2025</p>
                <h1 id="hero-h">Sowing advice tested on 125 years of rain</h1>
                <p className="hero__lead">
                  We checked every district for a sowing rain followed by 15 or more dry days. Saurashtra leads India. The demo
                  farmer and his neighbours are simulated; every other number is public data.
                </p>
                <div className="btn-row">
                  <PrimaryButton />
                  <button type="button" className="btn btn--secondary" onClick={onDemo}>Watch the demo</button>
                </div>
              </div>
              <div className="hero__media span-6 start-7 hero-frame">
                <p className="t-label muted">Share of the last 30 monsoons that started falsely</p>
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
            </div>
          </div>
        </section>

        <section className="section" id="storm" aria-labelledby="s-h">
          <div className="wrap grid">
            <div className="span-5">
              <div className="section-head">
                <h2 id="s-h">One storm, three rain totals</h2>
                <p>On 16 June 2025 a storm hit Amreli. Each source sees a grid box, never a field.</p>
              </div>
              <div className="stats storm-stats" data-moment="counter-rolls">
                <div className="stat"><p className="t-stat">173.6 mm</p><p className="t-small muted">IMD’s rain gauges</p></div>
                <div className="stat"><p className="t-stat">193.6 mm</p><p className="t-small muted">NASA’s satellite estimate</p></div>
                <div className="stat"><p className="t-stat">87.2 mm</p><p className="t-small muted">NASA’s MERRA-2 weather model</p></div>
              </div>
            </div>
            <div className="span-6 start-7 strip-panel">
              <div
                className="sat-bars"
                role="img"
                aria-label="Amreli, 16 June 2025: IMD gauges 173.6 mm, NASA satellite estimate 193.6 mm, NASA MERRA-2 weather model 87.2 mm"
              >
                <div className="sat-col"><span className="sat-bar"><span className="sat-fill is-gauge" style={{ height: `${(173.6 / 193.6) * 100}%` }} /></span><span className="sat-name">Gauges</span></div>
                <div className="sat-col"><span className="sat-bar"><span className="sat-fill is-sat" style={{ height: '100%' }} /></span><span className="sat-name">Satellite</span></div>
                <div className="sat-col"><span className="sat-bar"><span className="sat-fill is-model" style={{ height: `${(87.2 / 193.6) * 100}%` }} /></span><span className="sat-name">Model</span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="grid" aria-labelledby="p-h">
          <div className="wrap grid">
            <div className="span-5">
              <div className="section-head">
                <h2 id="p-h">A 27 km grid box, and one village</h2>
                <p>
                  Satellites and IMD see boxes about 27 km wide; weather models see 9 to 25 km. MEGHNAAD pins each report to the
                  farmer’s own village, among 279,102 villages and towns across India.
                </p>
              </div>
            </div>
            <div className="span-6 start-7 strip-panel">
              <svg className="precision-svg" viewBox="0 0 300 300" role="img" aria-label="A 27 km grid box, a 9 km model cell inside it, and one village inside that">
                <rect className="grid-box is-27" x="10" y="10" width="280" height="280" />
                <rect className="grid-box is-9" x="150" y="60" width="93" height="93" />
                <circle className="grid-box is-village" cx="200" cy="104" r="9" />
                <text x="20" y="32" className="grid-label">27 km satellite and IMD cell</text>
                <text x="152" y="172" className="grid-label">9 km model cell</text>
                <text x="214" y="100" className="grid-label is-strong">Chital</text>
              </svg>
            </div>
          </div>
        </section>

        <section className="section" id="replay" aria-labelledby="r-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="r-h">Replay June 2015, day by day</h2>
              <p className="muted">No forecast was saved when farmers sowed. With a correct 10-day forecast, MEGHNAAD would have said wait.</p>
            </div>
            <div className="replay-panel"><TimeMachine active jumpToken={0} compact /></div>
          </div>
        </section>
      </main>
      <SiteFooter line="The Megh Sabha decides on today’s data too" sub="Pick your own village in the console and ask whether to sow this week." />
    </>
  );
}
