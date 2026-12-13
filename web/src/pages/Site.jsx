import { useEffect, useState } from 'react';

const ARROW = (
  <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path className="m-arrow__stem" d="M1 6h8" /><path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
);

// The hero frames' palette, in both themes: a monsoon sky over black-cotton fields at dusk (kit effect painterly-landscape).
export const MONSOON_SKY = JSON.stringify({ bg: '#19212b', surface: '#242e39', ink: '#e8ebee', muted: '#6c7858', accent: '#d99a0b', accentInk: '#19140b' });

/**
 * A sub-page hero's frame: the home page's painted monsoon sky (each page its own seed and horizon, so the same
 * evening seen from another field), and the page's work on one lit card held up against it.
 */
export function SkyFrame({ seed, params, className = '', children }) {
  return (
    <div
      className={`hero__media span-6 start-7 hero-frame ${className}`.trim()}
      data-fx="painterly-landscape"
      data-fx-seed={seed}
      data-fx-palette={MONSOON_SKY}
      data-fx-params={JSON.stringify({ calm: 0, drift: 0.015, grain: 0.035, ...params })}
    >
      <div className="sky-card">{children}</div>
    </div>
  );
}

/** The one main action, worded the same in the nav, every hero and every close. */
export const PRIMARY = 'Try the live console';
export function PrimaryButton({ xl = false }) {
  return <a className={`btn btn--primary${xl ? ' btn--xl' : ''}`} href="/console">{PRIMARY}{ARROW}</a>;
}

const METHOD = [
  { href: '/how#agents', name: 'The Megh Sabha', line: 'Five agents check each report' },
  { href: '/how#units', name: 'Local rain words', line: 'Bitta and moosladhaar in mm' },
  { href: '/how#sources', name: 'Data sources', line: 'Where every number comes from' },
  { href: '/how#keys', name: 'Running it', line: 'No keys, no accounts, offline' },
];
const MORE = [
  { href: '/evidence#storm', name: 'One storm, three totals', line: 'Gauges, satellite and model disagree' },
  { href: '/evidence#replay', name: 'Replay June 2015', line: 'The false start, day by day' },
  { href: '/proof#accuracy', name: 'Accuracy', line: 'Measured, with the weak spots' },
];

function ThemeButton({ dark, onTheme }) {
  return (
    <button type="button" className="nav__theme" onClick={onTheme} aria-label={dark ? 'Switch to the light theme' : 'Switch to the dark theme'}>
      {dark ? (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></g></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" fill="currentColor" /></svg>
      )}
    </button>
  );
}

export function SiteHeader({ route, dark, onTheme, headerRef }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [route]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const cur = (p) => (route === p ? 'page' : undefined);
  return (
    <header className={`nav${open ? ' is-open' : ''}`} ref={headerRef}>
      <div className="wrap nav__bar">
        <a
          className="skip-link"
          href="#main"
          onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
        >
          Skip to content
        </a>
        <a className="nav__logo" href="/" aria-label="MEGHNAAD, home">
          <span className="mark" data-mark="ring" aria-hidden="true" />MEGHNAAD <span className="nav__hi" lang="hi" aria-hidden="true">मेघनाद</span>
        </a>
        <nav className="nav__links" aria-label="Main" onClick={(e) => { if (e.target.closest('a')) setOpen(false); }}>
          <div className="nav__item"><a className="nav__link" href="/" aria-current={cur('/')}>Story</a></div>
          <div className="nav__item">
            <a className="nav__link" href="/how" aria-current={cur('/how')}>
              Method <svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </a>
            <div className="nav__menu">
              <div className="wrap grid">
                <div className="menu-col span-3">
                  <p className="t-label">How it decides</p>
                  {METHOD.map((m) => <a key={m.href} href={m.href}>{m.name}<span>{m.line}</span></a>)}
                </div>
                <div className="menu-col span-3">
                  <p className="t-label">What we measured</p>
                  {MORE.map((m) => <a key={m.href} href={m.href}>{m.name}<span>{m.line}</span></a>)}
                </div>
              </div>
            </div>
          </div>
          <div className="nav__item"><a className="nav__link" href="/evidence" aria-current={cur('/evidence')}>Evidence</a></div>
          <div className="nav__item"><a className="nav__link" href="/proof" aria-current={cur('/proof')}>Proof</a></div>
        </nav>
        <div className="nav__actions">
          <ThemeButton dark={dark} onTheme={onTheme} />
          <PrimaryButton />
        </div>
        <button type="button" className="nav__toggle" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
    </header>
  );
}

/** The close and the footer, one section: the page's last line with the main action, then the links. */
export function SiteFooter({ line, sub }) {
  const year = new Date().getFullYear();
  return (
    <footer className="footer closing" aria-labelledby="close-h">
      <div className="wrap">
        <div className="closing__cta close--type">
          <div className="section-head">
            <h2 id="close-h">{line}</h2>
            {sub && <p className="t-lead muted close-sub">{sub}</p>}
          </div>
          <PrimaryButton xl />
        </div>
        <div className="closing__links">
          <div className="grid">
            <div className="span-6 stack-5">
              <a className="nav__logo" href="/"><span className="mark" data-mark="ring" aria-hidden="true" />MEGHNAAD <span className="footer__hi" lang="hi">मेघनाद</span></a>
              <p className="footer__lede">Sow now or wait, asked by voice in 23 languages.</p>
            </div>
            <div className="span-3 start-7 footer__col">
              <h3>Pages</h3>
              <ul>
                <li><a href="/">Story</a></li>
                <li><a href="/how">Method</a></li>
                <li><a href="/evidence">Evidence</a></li>
                <li><a href="/proof">Proof</a></li>
              </ul>
            </div>
            <div className="span-3 footer__col">
              <h3>Code</h3>
              <ul>
                <li><a href="https://github.com/Dhruv-Deku/meghnaad" rel="noreferrer">Source on GitHub</a></li>
                <li><a href="/how#keys">Run it with Docker</a></li>
              </ul>
            </div>
          </div>
          <div className="footer__legal">
            <span>© {year} MEGHNAAD, team Deku_Developers. Built for the Scaler and Wispr Flow “India Runs on Voice” hackathon.</span>
            <details className="credits">
              <summary>Data: IMD, NASA, ESA, Open-Meteo, ISRIC, DataMeet and OpenStreetMap</summary>
              <p>
                Rain: IMD 0.25° gridded rainfall (Pai et al. 2014); NASA GPM IMERG, POWER, MODIS, GRACE and TRMM LIS; ESA CCI soil
                moisture and WorldCover; CHIRPS; NOAA IBTrACS. Forecasts: Open-Meteo (ECMWF IFS and AIFS, NOAA GFS, ERA5). Soil: ISRIC
                SoilGrids 2.0. Boundaries: DataMeet (Survey of India), geoBoundaries. Map data © OpenStreetMap contributors. Earth
                imagery: NASA Visible Earth. 3D models made for MEGHNAAD in Blender. Demo neighbours’ reports are simulated from IMD gauges.
              </p>
            </details>
          </div>
        </div>
      </div>
    </footer>
  );
}
