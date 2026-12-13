import { useEffect, useRef, useState } from 'react';
import { useKit } from '../kit.js';
import { PrimaryButton, SiteFooter, SkyFrame } from './Site.jsx';
import { getFacts, getScoreboard, getAccuracy, getDistrictsCached } from '../api.js';
import { friendlyError } from '../errors.js';
import { notifyError } from '../notify.js';
import Reading from '../Reading.jsx';
import Thunder from '../Thunder.jsx';
import { FARMER } from '../farmer.js';

// P6: the proof screens. Every number comes from the server (/api/facts, /api/scoreboard, /api/districts,
// /api/accuracy) and opens its source.

function useData(load) {
  const [state, setState] = useState({ data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const retry = () => { setState({ data: null, error: null }); setAttempt((n) => n + 1); };
    load()
      .then((data) => alive && setState({ data, error: null, retry }))
      .catch((err) => {
        if (!alive) return;
        setState({ data: null, error: friendlyError(err), retry });
        notifyError(friendlyError(err), retry);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  return state;
}

function Loading({ error, what, retry }) {
  if (error) {
    return (
      <div className="proof-error" role="alert">
        <p>{error}</p>
        {retry && <button type="button" className="btn btn--secondary" onClick={retry}>Try again</button>}
      </div>
    );
  }
  return <div className="proof-skeleton" role="status" aria-label={`Loading ${what}`}><span /><span /><span /></div>;
}

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';

/**
 * The server's notes as a reader expects them: "≥ 20 mm" and "under 2.5 mm" for ">= 20 mm" and "< 2.5 mm", en dashes
 * in ranges ("2015–2025", "10 Jun–7 Aug", "June–September", "Jun–Sep"). capital: start with a capital letter.
 */
export function tidyText(text, { capital = false } = {}) {
  if (typeof text !== 'string') return text;
  const t = text
    .replace(/>=\s*/g, '≥ ')
    .replace(/<=\s*/g, '≤ ')
    .replace(/(^|[\s(])<\s*(?=\d)/g, '$1under ')
    .replace(/\b(\d{4})-(\d{4})\b/g, '$1–$2')
    .replace(/\b(\d{1,2} [A-Z][a-z]{2}) - (\d{1,2} [A-Z][a-z]{2})\b/g, '$1–$2')
    .replace(new RegExp(`\\b(${MONTH})-(${MONTH})\\b`, 'g'), '$1–$2');
  return capital ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

const isNumber = (v) => typeof v === 'number' || /^-?[\d.]+$/.test(String(v));

/** A fact as a big number; the tile opens its source and note. */
function FactTile({ fact, extra }) {
  const [open, setOpen] = useState(false);
  // "million (about 14.6 crore)": the aside after the unit is set like "vs 9% for India", not in the figure's mono
  const aside = /^(.*?)\s*\((.+)\)$/.exec(fact.unit ?? '');
  const unit = aside ? aside[1] : fact.unit;
  return (
    <li className={`fact${open ? ' is-open' : ''}`}>
      <button type="button" className="fact-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="fact-value">
          {isNumber(fact.value) ? <Reading value={Number(fact.value)} unit={unit} /> : <span className="reading">{fact.value} <small>{unit}</small></span>}
          {aside && <span className="fact-vs"> {aside[2]}</span>}
          {extra}
        </span>
        <span className="fact-text">{fact.text}</span>
      </button>
      {open && (
        <div className="fact-source">
          <p>{fact.url ? <a href={fact.url} target="_blank" rel="noreferrer">{fact.source}</a> : fact.source}</p>
          {fact.note && <p>{fact.note}</p>}
        </div>
      )}
    </li>
  );
}

const LEAD = ['false_start_amreli', 'june_2015', 'satellite_vs_gauges', 'nearby_gauges'];

export function orderFacts(local) {
  const byId = new Map((local ?? []).map((f) => [f.id, f]));
  const lead = LEAD.map((id) => byId.get(id)).filter(Boolean);
  const rest = (local ?? []).filter((f) => !LEAD.includes(f.id) && f.id !== 'false_start_india');
  return { lead, rest, india: byId.get('false_start_india') };
}

function useFacts() { return useData(getFacts); }

/** The four facts the story leans on, large, for the hero's frame. */
function LeadFacts({ facts }) {
  const { data, error, retry } = facts;
  if (!data) return <Loading error={error} retry={retry} what="facts" />;
  const { lead, india } = orderFacts(data.local);
  return (
    <ul className="fact-grid fact-grid--lead">
      {lead.map((f) => (
        <FactTile key={f.id} fact={f} extra={f.id === 'false_start_amreli' && india ? <span className="fact-vs"> vs <Reading value={india.value} unit={india.unit} /> for India</span> : null} />
      ))}
    </ul>
  );
}

function LocalFacts({ facts }) {
  const { data, error, retry } = facts;
  if (!data) return <Loading error={error} retry={retry} what="facts" />;
  return <ul className="fact-grid">{orderFacts(data.local).rest.slice(0, 8).map((f) => <FactTile key={f.id} fact={f} />)}</ul>;
}

function NationalFacts({ facts }) {
  const { data, error, retry } = facts;
  if (!data) return <Loading error={error} retry={retry} what="facts" />;
  return (
    <>
      <ul className="fact-grid">{(data.national ?? []).slice(0, 8).map((f) => <FactTile key={f.id} fact={f} />)}</ul>
      {data.note && <p className="proof-note">{tidyText(data.note, { capital: true })}</p>}
    </>
  );
}

const STATUS = { sign_never_appeared: 'The sign never appeared in these years', not_testable: 'Not testable with measured data' };

const FOLK_FIRST = 4;

function FolkPanel() {
  const { data, error, retry } = useData(getScoreboard);
  const [all, setAll] = useState(false);
  if (!data) return <Loading error={error} retry={retry} what="the folk scoreboard" />;
  // the scored sayings first (they carry the bars), then the ones the data could not test; four until asked for more,
  // so the section stays near one screen
  const rows = [...data.rows].sort((a, b) => (a.status === 'scored' ? 0 : 1) - (b.status === 'scored' ? 0 : 1));
  const shown = all ? rows : rows.slice(0, FOLK_FIRST);
  return (
    <>
      <ul className="folk-rows" id="folk-list">
        {shown.map((r) => {
          const scored = r.status === 'scored';
          return (
            <li key={r.id} className={`folk-row${scored ? '' : ' is-untested'}`}>
              {/* upright, in quotation marks: a sentence-long italic line was hard to read */}
              <p className="folk-saying">“{r.meaning}”</p>
              <p className="folk-poet">{r.poet}{r.outcome ? `. Counted as right when: ${tidyText(r.outcome)}` : ''}</p>
              {scored ? (
                <div className="folk-bars" role="img" aria-label={`Right ${r.hitRatePct}% of ${r.timesSignAppeared} times, against ${r.baseRatePct}% on an ordinary day`}>
                  <div className="folk-bar"><span className="folk-label">After the sign ({r.timesRight} of {r.timesSignAppeared})</span><span className="folk-track"><span className="folk-fill is-hit" style={{ width: `${r.hitRatePct}%` }} /></span><Reading value={r.hitRatePct} unit="%" /></div>
                  <div className="folk-bar"><span className="folk-label">On an ordinary day</span><span className="folk-track"><span className="folk-fill" style={{ width: `${r.baseRatePct}%` }} /></span><Reading value={r.baseRatePct} unit="%" /></div>
                </div>
              ) : <p className="folk-status">{STATUS[r.status] ?? r.status}</p>}
              {r.note && <p className="folk-note">{r.note}</p>}
            </li>
          );
        })}
      </ul>
      {rows.length > FOLK_FIRST && (
        <button type="button" className="btn btn--secondary folk-more" aria-expanded={all} aria-controls="folk-list" onClick={() => setAll((a) => !a)}>
          {all ? `Show the first ${FOLK_FIRST}` : `Show all ${rows.length} sayings`}
        </button>
      )}
    </>
  );
}

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const hourWords = (h) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`);

/** "In Amreli 85% of lightning strikes between noon and 9 pm, peaking at 2 pm in September." */
export function lightningLine(district, l) {
  if (!l) return '';
  const parts = [`In ${district}`];
  if (l.afternoonEveningSharePct != null) parts.push(`${l.afternoonEveningSharePct}% of lightning strikes between noon and 9 pm`);
  const peak = [l.peakHourLocal != null ? `at ${hourWords(l.peakHourLocal)}` : '', l.peakMonth ? `in ${MONTH_NAMES[l.peakMonth - 1]}` : ''].filter(Boolean).join(' ');
  return `${parts.join(' ')}${peak ? `, peaking ${peak}` : ''}.`;
}

/**
 * Small bars; tone 'danger' (lightning, the default) or 'rain' (rain normals). The peak carries the colour and its
 * value, and so does any bar within 15% of it (Amreli's September and October lightning are 24% and 21%: marking
 * one alone overstated the peak). unit: written after each marked value.
 */
export function Bars({ values, labels, peak, label, tone = 'danger', unit = tone === 'rain' ? ' mm' : '%' }) {
  const max = Math.max(1, ...values);
  const marked = (v, i) => i === peak || (peak != null && peak >= 0 && v >= max * 0.85);
  return (
    <div className={`lp-bars tone-${tone}`} role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} className="lp-col">
          {/* the bars share the column above the tick (20px); the tallest takes 85% of it, so its value fits above.
              The value is placed out of the flow, so a marked bar is never squeezed shorter than its neighbours */}
          <span className={`lp-bar${marked(v, i) ? ' is-peak' : ''}`} style={{ height: `calc((100% - 20px) * ${((v / max) * 0.85).toFixed(4)})` }}>
            {marked(v, i) && <span className="lp-val" aria-hidden="true">{Math.round(v)}{unit}</span>}
          </span>
          <span className="lp-tick">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}

function LightningProfile({ district }) {
  const { data, error, retry } = useData(getDistrictsCached);
  if (!data) return <Loading error={error} retry={retry} what="the lightning profile" />;
  const rec = data.districts?.find((d) => d.district === district);
  const l = rec?.lightning;
  if (!l?.monthlySharePct) return <p className="proof-note">No lightning profile for {district}.</p>;
  const peakMonth = l.monthlySharePct.indexOf(Math.max(...l.monthlySharePct));
  const peakHour = l.hourlySharePct?.indexOf(Math.max(...l.hourlySharePct)) ?? -1;
  return (
    <section className="lp">
      <h3 className="proof-h3">When lightning strikes in {district}</h3>
      <p className="proof-lead">{lightningLine(district, l)}</p>
      <p className="lp-cap">Share of the year's flashes, by month</p>
      <Bars values={l.monthlySharePct} labels={MONTHS} peak={peakMonth} label={`Lightning by month in ${district}`} />
      {l.hourlySharePct && (
        <>
          <p className="lp-cap">By hour of the day (local time)</p>
          <Bars values={l.hourlySharePct} labels={l.hourlySharePct.map((_, h) => (h % 6 === 0 ? String(h) : ''))} peak={peakHour} label={`Lightning by hour in ${district}`} />
        </>
      )}
      <p className="proof-source">NASA TRMM LIS climatology, 1998–2013; {l.flashesPerKm2Year} flashes per km² a year{l.indiaRank ? `, rank ${l.indiaRank} in India` : ''}</p>
    </section>
  );
}

function ThunderPanel() {
  return (
    <>
      <Thunder heading="h3" />
      <LightningProfile district={FARMER.district} />
    </>
  );
}

const LANG_NAMES = { hi_in: 'Hindi', gu_in: 'Gujarati', mr_in: 'Marathi', kn_in: 'Kannada', te_in: 'Telugu', ta_in: 'Tamil', bn_in: 'Bengali', en_in: 'English' };
const RULES = [
  ['firstRain', 'Sow on the first good rain'],
  ['soilRule', 'Wait until the soil is ready'],
  ['meghnaad', 'MEGHNAAD: soil ready and the usual onset'],
  ['oldReplayRule', 'Old rule: wait while history says risky'],
];

/** part 'advice': the sowing rules and the forecasts; part 'inputs': the satellite and speech-to-text it reads from. */
function AccuracyPanel({ accuracy, part }) {
  const { data, error, retry } = accuracy;
  if (!data) return <Loading error={error} retry={retry} what="accuracy" />;
  const advice = part === 'advice';
  const { speech, satellite, forecasts, sowingAdvice: sow } = advice
    ? { sowingAdvice: data.sowingAdvice, forecasts: data.forecasts }
    : { satellite: data.satellite, speech: data.speech };
  const fc = (m) => forecasts?.[m];
  return (
    <>
      {sow && (
        <section className="acc">
          <h3 className="proof-h3">Sowing advice, {sow.places} places, {sow.testYears} ({sow.firstRain?.farmerSeasons} farmer-seasons)</h3>
          <table className="acc-table">
            <thead><tr><th scope="col">Rule</th><th scope="col">Seed lost</th><th scope="col">Never sowed</th><th scope="col">Days later</th></tr></thead>
            <tbody>
              {RULES.filter(([k]) => sow[k]).map(([k, name]) => (
                <tr key={k} className={k === 'meghnaad' ? 'is-ours' : ''}>
                  <th scope="row">{name}</th>
                  <td><Reading value={sow[k].seedLostPct} unit="%" /></td>
                  <td><Reading value={sow[k].neverSowedPct} unit="%" /></td>
                  <td><Reading value={sow[k].avgDaysLate} unit="days" /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {sow.definitions && (
            <p className="proof-note">
              First rain: {tidyText(sow.definitions.firstRain)}. Seed lost: {tidyText(sow.definitions.seedLost)}. Rule chosen on {tidyText(sow.trainYears)}, tested on {tidyText(sow.testYears)}. {tidyText(sow.source)}.
            </p>
          )}
        </section>
      )}
      {forecasts && (
        <section className="acc">
          <h3 className="proof-h3">Forecasts, {forecasts.places} places, {forecasts.years?.join(' and ')} monsoons</h3>
          <table className="acc-table">
            <thead><tr><th scope="col">Model and question</th><th scope="col">Right</th><th scope="col">Caught</th><th scope="col">False alarms</th></tr></thead>
            <tbody>
              {[['ecmwf', 'ECMWF'], ['gfs', 'GFS']].flatMap(([m, name]) => [['rainNext3Days', 'rain in the next 3 days'], ['fullyDryWeek', 'a fully dry week']]
                .filter(([q]) => fc(m)?.[q])
                .map(([q, words]) => (
                  <tr key={`${m}-${q}`}>
                    <th scope="row">{name}: {words}</th>
                    <td><Reading value={fc(m)[q].accuracyPct} unit="%" /></td>
                    <td><Reading value={fc(m)[q].hitRatePct} unit="%" /></td>
                    <td><Reading value={fc(m)[q].falseAlarmPct} unit="%" /></td>
                  </tr>
                )))}
            </tbody>
          </table>
          <p className="proof-note">{tidyText(forecasts.source)}.</p>
        </section>
      )}
      {satellite && (
        <section className="acc">
          <h3 className="proof-h3">Satellite rain at Amreli, {tidyText(satellite.period)}</h3>
          <ul className="facts is-small">
            <li className="fact"><span className="fact-value"><Reading value={satellite.rainDaysCaughtPct} unit="%" /></span><span className="fact-text">of the days the gauges had rain, the satellite saw rain too</span></li>
            <li className="fact"><span className="fact-value"><Reading value={satellite.bigRainDaysCaughtPct} unit="%" /></span><span className="fact-text">of the days the gauges had 50 mm or more, it saw over 25 mm</span></li>
          </ul>
          <p className="proof-note">{tidyText(satellite.source)}.</p>
        </section>
      )}
      {speech?.languages && (
        <section className="acc">
          <h3 className="proof-h3">Speech to text ({speech.model})</h3>
          <table className="acc-table">
            <thead><tr><th scope="col">Language</th><th scope="col">Words wrong</th><th scope="col">Clips</th></tr></thead>
            <tbody>
              {Object.entries(speech.languages).map(([k, v]) => (
                <tr key={k}><th scope="row">{LANG_NAMES[k] ?? k}</th><td><Reading value={v.wordErrorPct} unit="%" /></td><td>{v.clips}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="proof-note">{tidyText(speech.note)} {tidyText(speech.source)}.</p>
        </section>
      )}
    </>
  );
}

function Part({ id, title, line, h = 1, children }) {
  return (
    <section className="section" id={id} style={{ '--h': h }} aria-labelledby={`${id}-h`}>
      <div className="wrap">
        <div className="section-head">
          <h2 id={`${id}-h`}>{title}</h2>
          {line && <p className="muted">{line}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

export default function Proof() {
  const root = useRef(null);
  useKit(root);
  const facts = useFacts();
  const accuracy = useData(getAccuracy);
  return (
    <>
      <main id="main" tabIndex={-1} ref={root} className="page proof">
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5" data-moment="liquid-type">
                <h1 id="hero-h" className="mo-lt__type">Sowing advice, scored against measured rain</h1>
                <p className="hero__lead">
                  Every number here comes from MEGHNAAD’s server: what it gets right, where it helps only a little, and how folk sayings
                  score against measured rain.
                </p>
                <div className="btn-row"><PrimaryButton /></div>
              </div>
              <SkyFrame seed={5} params={{ horizon: 0.58, side: -1, hillY: 0.1 }}>
                <LeadFacts facts={facts} />
                <p className="sky-card__note">Click a figure to see its source</p>
              </SkyFrame>
            </div>
          </div>
        </section>
        {/* one section for both sets of figures: apart, each filled under half its screen */}
        <Part id="figures" title="Amreli and India in figures">
          <h3 className="proof-h3" id="amreli">Amreli and Saurashtra</h3>
          <LocalFacts facts={facts} />
          <h3 className="proof-h3" id="india">India’s rain-fed farms</h3>
          <NationalFacts facts={facts} />
        </Part>
        <Part id="accuracy" title="MEGHNAAD’s accuracy, weak spots included" line="Measured on past seasons the rules never saw. Where MEGHNAAD helps only a little, the table says so."><AccuracyPanel accuracy={accuracy} part="advice" /></Part>
        <Part id="inputs" title="How well MEGHNAAD hears and sees" line="The satellite rain and the speech-to-text the advice starts from, scored the same way."><AccuracyPanel accuracy={accuracy} part="inputs" /></Part>
        <Part id="folk" title="Folk sayings scored on Amreli’s 2010–2025 rain"><FolkPanel /></Part>
        <Part id="thunder" title="MEGHNAAD’s thunder timer and lightning hours"><ThunderPanel /></Part>
      </main>
      <SiteFooter line="Every figure on this page is in the console too" sub="Open the Data desk there for the district behind each number." />
    </>
  );
}
