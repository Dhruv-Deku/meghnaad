import { useRef } from 'react';
import { useKit } from '../kit.js';
import TimeMachine from '../TimeMachine.jsx';
import Reading from '../Reading.jsx';
import { PrimaryButton, SiteFooter, SkyFrame } from './Site.jsx';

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
                <h1 id="hero-h">Sowing advice tested on 125 years of rain</h1>
                <p className="hero__lead">
                  We checked all 696 districts, 1901 to 2025, for a sowing rain followed by 15 or more dry days. Saurashtra leads
                  India. The demo farmer and his neighbours are simulated; every other number is public data.
                </p>
                <div className="btn-row">
                  <PrimaryButton />
                  <button type="button" className="btn btn--secondary" onClick={onDemo}>Watch the demo</button>
                </div>
              </div>
              <SkyFrame seed={71} params={{ horizon: 0.66, side: 1, hillY: 0.18 }}>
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
              </SkyFrame>
            </div>
          </div>
        </section>

        {/* the storm and the grid box share one screen: apart, each filled about half of its own. The words on the
            left line up with their pictures on the right: three totals beside the bars, the grid box beside the boxes */}
        <section className="section" id="storm" aria-labelledby="s-h">
          <div className="wrap grid">
            <div className="span-5 storm-text">
              <div className="section-head">
                <h2 id="s-h">One storm, three rain totals</h2>
                <p>On 16 June 2025 a storm hit Amreli. Each source sees a grid box, never a field.</p>
              </div>
              <div className="stats storm-stats" data-moment="counter-rolls">
                <div className="stat"><p className="t-stat">173.6 mm</p><p className="t-small muted">IMD’s rain gauges</p></div>
                <div className="stat"><p className="t-stat">193.6 mm</p><p className="t-small muted">NASA’s satellite estimate</p></div>
                <div className="stat"><p className="t-stat">87.2 mm</p><p className="t-small muted">NASA’s MERRA-2 weather model</p></div>
              </div>
              <h3 id="grid" className="storm-h3">A 27 km grid box, and one village</h3>
              <p className="storm-p">
                Satellites and IMD see boxes about 27 km wide; weather models see 9 to 25 km. MEGHNAAD pins each report to the
                farmer’s own village, among 279,102 villages and towns across India.
              </p>
            </div>
            <div className="span-6 start-7 strip-panel storm-panel">
              <div
                className="sat-bars"
                role="img"
                aria-label="Amreli, 16 June 2025: IMD gauges 173.6 mm, NASA satellite estimate 193.6 mm, NASA MERRA-2 weather model 87.2 mm"
              >
                {/* each total on its own bar; the tallest bar is 88% of the frame, so its value has room above it */}
                {[['Gauges', 'is-gauge', 173.6], ['Satellite', 'is-sat', 193.6], ['Model', 'is-model', 87.2]].map(([name, cls, mm]) => (
                  <div key={name} className="sat-col">
                    <span className="sat-bar">
                      <span className={`sat-fill ${cls}`} style={{ height: `${(mm / 193.6) * 88}%` }}>
                        <span className="sat-on" aria-hidden="true">{mm} <small>mm</small></span>
                      </span>
                    </span>
                    <span className="sat-name">{name}</span>
                  </div>
                ))}
              </div>
              <svg className="precision-svg" viewBox="0 0 300 300" role="img" aria-label="A 27 km grid box, a 9 km model cell inside it, and one village inside that">
                <rect className="grid-box is-27" x="10" y="10" width="280" height="280" />
                <rect className="grid-box is-9" x="150" y="60" width="93" height="93" />
                <circle className="grid-box is-village" cx="200" cy="104" r="9" />
                <text x="20" y="32" className="grid-label">27 km satellite and IMD cell</text>
                <text x="152" y="172" className="grid-label">9 km model cell</text>
                <text x="200" y="134" textAnchor="middle" className="grid-label is-strong">Chital</text>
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
