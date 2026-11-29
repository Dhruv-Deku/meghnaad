import { useRef } from 'react';
import { gsap, useGSAP, revealHeadings, reducedMotion, heroProgress, callProgress } from '../motion/motion.js';
import { Globe3D, Model3D, Cta } from './shared.jsx';

// Amreli from 22 June 2015, one cell per day (IMD gauges; docs/TEAM-GUIDE.md §8).
// IMD daily rain at Amreli, 22 June to 22 July 2015 (GET /api/timemachine): sown on 26 June, then 27 dry days.
const JUNE_2015 = [3.1, 11.6, 42.1, 123.1, ...Array(27).fill(0)];
const SOW_INDEX = 4;
const DRY_FROM = 4;

const CALL = [
  { title: 'Ramesh just talks', body: <p>No menu, no buttons to learn. He opens MEGHNAAD and says what happened, or asks what he wants to know, by voice or text.</p> },
  { title: 'MEGHNAAD listens', body: <blockquote lang="hi">Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Bataiye, kya hua?</blockquote> },
  {
    title: 'Ramesh answers in his own words',
    body: (
      <>
        <blockquote className="is-farmer" lang="hi">Do ghante moosladhaar hui. Haan, khet mein paani bhar gaya.</blockquote>
        <p>That becomes about 120 mm of rain and standing water. MEGHNAAD asks only what is missing, the soil, reads it back, and he says “haan”.</p>
      </>
    ),
  },
  {
    title: 'The Megh Sabha weighs every source',
    body: (
      <ul className="sources">
        <li><strong>127 mm</strong> seen by NASA’s satellite over Chital</li>
        <li><strong>156 mm</strong> reported by 10 neighbours within 10 km</li>
        <li><strong>67%</strong> of the last 30 monsoons had a 10-day dry spell after the first rain</li>
      </ul>
    ),
  },
  {
    title: 'The advice, spoken back',
    body: (
      <>
        <blockquote lang="hi">Ramesh bhai, mitti mein achhi nami hai, moongfali bo sakte ho. Par dhyan rahe: pichhle tees saal mein 67 pratishat baar pehli baarish ke baad das din sookha pada. Is din ka forecast hamare paas nahi hai.</blockquote>
        <p className="verdict-line is-go">Sow, with a warning</p>
        <p>On 25 June 2015 no forecast was available, and 27 dry days followed. Live, MEGHNAAD reads today’s 15-day forecast before it answers.</p>
      </>
    ),
  },
];

export default function Home({ dark, webgl, onDemo }) {
  const root = useRef(null);
  const still = reducedMotion();

  // Plays the whole flight from orbit to Chital, then stops at the false-start section.
  const flyIn = () => {
    const target = root.current?.querySelector('.falsestart');
    if (!target) return;
    if (window.__lenis) window.__lenis.scrollTo(target, { duration: 4.5, easing: (t) => 1 - (1 - t) ** 3 });
    else target.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
  };

  useGSAP(() => {
    revealHeadings(root.current);
    if (still) {
      heroProgress.value = 0.45;
      return;
    }
    heroProgress.value = 0;

    // 1. From orbit to the village: the Earth flies in while three captions trade places.
    const hero = gsap.timeline({
      scrollTrigger: {
        trigger: '.orbit', start: 'top top', end: '+=260%', scrub: 0.6, pin: true,
        onUpdate: (s) => { heroProgress.value = s.progress; },
      },
    });
    hero.to('.scroll-cue', { autoAlpha: 0, duration: 0.04 }, 0)
      .to('.orbit-intro', { autoAlpha: 0, y: -70, ease: 'power1.in', duration: 0.18 }, 0.04);
    const caps = gsap.utils.toArray('.orbit-cap');
    caps.forEach((c, i) => {
      const at = 0.36 + i * 0.2;
      hero.fromTo(c, { autoAlpha: 0, y: 48 }, { autoAlpha: 1, y: 0, duration: 0.07, ease: 'power2.out' }, at);
      if (i < caps.length - 1) hero.to(c, { autoAlpha: 0, y: -48, duration: 0.06, ease: 'power2.in' }, at + 0.15);
    });
    hero.to({}, { duration: 0.06 }, 0.94);

    // 2. The false start, day by day.
    const strip = { trigger: '.strip', start: 'top 85%', end: 'bottom 45%', scrub: 0.4 };
    gsap.from('.strip-rain', { scaleY: 0, transformOrigin: '50% 100%', ease: 'none', stagger: 0.04, scrollTrigger: strip });
    gsap.from('.strip-day.is-dry', { opacity: 0, ease: 'none', stagger: 0.04, scrollTrigger: { ...strip } });
    gsap.from('.big-ratio', { yPercent: 35, opacity: 0, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: '.big-ratio', start: 'top 88%', once: true } });

    // 3. One call, pinned: each moment takes over from the last while the phone turns.
    const steps = gsap.utils.toArray('.call-step');
    const call = gsap.timeline({
      scrollTrigger: {
        trigger: '.callseq', start: 'top top', end: `+=${steps.length * 85}%`, scrub: 0.5, pin: true,
        onUpdate: (s) => { callProgress.value = s.progress; },
      },
    });
    steps.forEach((el, i) => {
      if (i > 0) call.fromTo(el, { autoAlpha: 0, y: 56 }, { autoAlpha: 1, y: 0, duration: 1 }, i * 2 - 0.6);
      if (i < steps.length - 1) call.to(el, { autoAlpha: 0, y: -56, duration: 1 }, i * 2 + 0.6);
    });
    call.fromTo('.callseq-bar i', { scaleX: 0 }, { scaleX: 1, ease: 'none', duration: call.duration() }, 0);
  }, { scope: root });

  return (
    <div ref={root} className={`page home${still ? ' is-static' : ''}`}>
      <section className="orbit" aria-labelledby="hero-title">
        <div className="orbit-stage" aria-hidden="true">
          <Globe3D dark={dark} webgl={webgl} progress={heroProgress} />
        </div>
        <div className="orbit-intro wrap">
          <h1 id="hero-title" data-reveal><span className="h-line">Satellites see clouds<span className="sr-only">.</span></span> <span className="h-line">MEGHNAAD hears the rain</span></h1>
          <p className="lede">
            After rain, a farmer in Saurashtra just tells MEGHNAAD what happened, in Hindi, Gujarati or 21 other Indian languages, by voice or text.
            MEGHNAAD listens and says whether to sow now or wait.
          </p>
          <div className="actions">
            <a className="btn btn-primary btn-lg" href="#/console">Try the call</a>
            <button type="button" className="btn btn-secondary btn-lg" onClick={onDemo}>Watch the demo</button>
          </div>
        </div>
        <div className="orbit-caps wrap">
          <p className="orbit-cap">
            <span className="cap-big">Satellites see a 27 km box</span>
            <span className="cap-small">IMD and NASA rain grids come in cells about 27 km wide.</span>
          </p>
          <p className="orbit-cap">
            <span className="cap-big">Forecast models see 9 to 25 km</span>
            <span className="cap-small">On 38% of rainy days, a spot 15 km away gets over a quarter more or less rain.</span>
          </p>
          <p className="orbit-cap">
            <span className="cap-big">MEGHNAAD sees the village</span>
            <span className="cap-small">Chital, Amreli district. The farmer is the sensor.</span>
          </p>
        </div>
        <button type="button" className="scroll-cue" onClick={flyIn}>
          <span>Scroll, or click to fly in</span><i aria-hidden="true" />
        </button>
      </section>

      <section className="falsestart wrap" aria-labelledby="fs-title">
        <div>
          <p className="big-ratio" aria-hidden="true">1 in 3</p>
          <h2 id="fs-title" data-reveal>monsoons in Amreli start falsely</h2>
          <p className="body-lg">
            After the first good rain, farmers sow. When a long dry spell follows, the seed dies in the soil and they pay
            to sow again. In Amreli that happened in 34% of the last 30 monsoons. The median Indian district sees 9%.
          </p>
          <p className="source">15 or more dry days right after the sowing rain. IMD gridded rainfall, 1996 to 2025.</p>
        </div>
        <div>
          <h3 className="case-title">June 2015, Amreli</h3>
          <figure className="strip" aria-label="Daily rain at Amreli from 22 June 2015: 42 mm on 24 June, then 123 mm on 25 June. Farmers sowed on 26 June and 27 dry days followed.">
            <div className="strip-days" aria-hidden="true">
              {JUNE_2015.map((mm, i) => (
                <span key={i} className={`strip-day${i >= DRY_FROM ? ' is-dry' : ''}${i === SOW_INDEX ? ' is-sow' : ''}`}>
                  <span className="strip-rain" style={{ height: `${Math.max(3, (mm / 123) * 100)}%` }} />
                </span>
              ))}
            </div>
            <div className="strip-notes" aria-hidden="true">
              <span className="strip-note">123 mm on 25 June</span>
              <span className="strip-note">Sowed 26 June</span>
              <span className="strip-note">Then 27 dry days</span>
            </div>
          </figure>
          <p className="body">Farmers saw 165 mm in two days and sowed. No forecast was saved for that day; today MEGHNAAD reads 133 forecast runs before it answers.</p>
        </div>
      </section>

      <section className="callseq" aria-labelledby="call-title">
        <div className="callseq-inner wrap">
          <div className="callseq-model">
            <Model3D name="phone" dark={dark} webgl={webgl} className="model-view model-phone" progress={callProgress} />
          </div>
          <div className="callseq-text">
            <h2 id="call-title" data-reveal>One call, from the first ring to the advice</h2>
            <ol className="call-steps">
              {CALL.map((s, i) => (
                <li key={s.title} className="call-step">
                  <p className="step-count">{i + 1} of {CALL.length}</p>
                  <h3>{s.title}</h3>
                  {s.body}
                </li>
              ))}
            </ol>
            <div className="callseq-bar" aria-hidden="true"><i /></div>
          </div>
        </div>
      </section>

      <Cta line="Hear it for yourself" onDemo={onDemo} next={{ href: '#/how', label: 'Next: how MEGHNAAD decides' }} />
    </div>
  );
}
