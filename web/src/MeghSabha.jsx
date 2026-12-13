import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { postSabha, postPhrase } from './api.js';
import { speak } from './voice.js';
import { notifyError } from './notify.js';
import { AGENT_ICONS, RefereeIcon } from './Icons.jsx';
import Reading from './Reading.jsx';
import { friendlyError } from './errors.js';

export const REVEAL_MS = 700;

const GO = new Set(['sow', 'irrigate', 'spray', 'harvest_now']);
const LABELS = {
  sow: 'SOW',
  irrigate: 'IRRIGATE',
  skip_irrigation: "DON'T IRRIGATE",
  spray: 'SPRAY',
  dont_spray: "DON'T SPRAY",
  protect_frost: 'PROTECT FROM FROST',
  no_frost: 'NO FROST EXPECTED',
  too_late: 'TOO LATE TO SOW',
  harvest_now: 'HARVEST NOW',
};

/** Green for "go" advice, amber for "wait/don't". */
export const adviceTone = (advice) => (GO.has(advice) ? 'go' : 'wait');

/** The server's referee.go decides the colour (CONTRACT v2); the advice code is the fallback. */
export const refereeTone = (referee) => (typeof referee?.go === 'boolean' ? (referee.go ? 'go' : 'wait') : adviceTone(referee?.advice));

export function adviceLabel(referee) {
  const { advice, waitDays } = referee ?? {};
  if (advice === 'wait') {
    if (waitDays == null) return 'WAIT';
    return `WAIT ${waitDays} DAY${waitDays === 1 ? '' : 'S'}`;
  }
  return LABELS[advice] ?? String(advice ?? '—').replace(/_/g, ' ').toUpperCase();
}

// Agent verdict codes from CONTRACT v2 (and B3's no_amount), in short plain words.
const VERDICTS = {
  confirms: 'Rain confirmed', sees_less: 'Saw less rain', sees_more: 'Saw more rain', rain_seen: 'Rain seen', dry: 'Saw no rain', no_data: 'No satellite data',
  dry_spell_likely: 'Dry spell likely', rain_coming: 'Rain coming', stable: 'Weather stable', dry_and_stable: 'Dry and stable',
  trusted: 'Trusted', doubtful: 'Doubtful', rejected: 'Rejected', neighbours_only: 'Neighbours only', no_reports: 'No reports nearby', no_amount: 'No amount yet',
  predicts_rain_soon: 'Says rain soon', predicts_wet_season: 'Says a wet season', predicts_dry_season: 'Says a dry season',
  predicts_good_season: 'Says a good season', predicts_crop_loss: 'Warns of crop loss', predicts_good_rabi: 'Says a good rabi', no_match: 'No saying fits',
};
export const humanVerdict = (v) => {
  if (VERDICTS[v]) return VERDICTS[v];
  const t = String(v ?? '').replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const MODELS = { ecmwf_ifs025: 'ECMWF', gfs_seamless: 'GFS' };
/** "ECMWF 18.6 mm, GFS 42.6 mm" from referee.forecastThen (replays from 2024 on). */
export function forecastLine(ft) {
  if (!ft || typeof ft !== 'object') return '';
  return Object.entries(ft)
    .filter(([, v]) => v?.weekMm != null)
    .map(([k, v]) => `${MODELS[k] ?? k} ${v.weekMm} mm`)
    .join(', ');
}

const WARNINGS = {
  report_rejected: { tone: 'danger', text: 'Fake report rejected: it contradicts the neighbours, so the Sabha decided without it.' },
  blight_weather: { tone: 'wait', text: 'Blight weather: humid and warm, the conditions jeera blight needs.' },
};
export const warningFor = (code) => WARNINGS[code] ?? { tone: 'wait', text: String(code).replace(/_/g, ' ') };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayMonth = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** CONTRACT v3.3 reasons worth saying in words; others are covered by the risk line. */
export function reasonText(referee) {
  if (referee?.reason === 'soil_ready_no_forecast') return 'Soil is ready. No forecast exists for this day, so the history is a warning, not a reason to wait.';
  if (referee?.reason === 'before_usual_onset' && referee.usualOnset) return `Soil is ready, but it is before the usual monsoon start here (${dayMonth(referee.usualOnset)}).`;
  return '';
}

/** In replays dryRiskPct is history, not a forecast (CONTRACT v3.3); live it is the 15-day ensemble. */
export function riskLabel(referee) {
  if (!referee || !('decisionBasis' in referee)) return 'Dry-spell risk';
  return referee.decisionBasis === 'ensemble' ? 'Dry-spell risk, next 15 days' : 'History (30 monsoons)';
}

/** A number with its source: click or tap to see where it came from. */
export function NumberChip({ n }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="chip-wrap">
      <button
        type="button"
        className={`chip ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
      >
        <span className="chip-label">{n.label}</span> <strong>{n.value == null ? '—' : <Reading value={n.value} unit={n.unit ?? ''} />}</strong>
      </button>
      {open && (
        <span className="chip-pop" role="tooltip">
          <span className="chip-pop-title">Source</span>
          {n.source ?? 'Source not given'}
        </span>
      )}
    </span>
  );
}

function AgentCard({ agent }) {
  const Icon = AGENT_ICONS[agent.name];
  return (
    <motion.article
      className="agent-card"
      data-testid="agent-card"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
    >
      <header className="agent-head">
        <span className={`agent-icon agent-${String(agent.name).toLowerCase()} verdict-${agent.verdict}`}>{Icon ? <Icon /> : null}</span>
        <span className="agent-name">{agent.name}</span>
        <span className="agent-verdict">{humanVerdict(agent.verdict)}</span>
      </header>
      {agent.line && <p className="agent-line">{agent.line}</p>}
      {agent.numbers?.length > 0 && (
        <div className="chips">
          {agent.numbers.map((n, i) => <NumberChip key={`${n.label}-${i}`} n={n} />)}
        </div>
      )}
    </motion.article>
  );
}

function Why({ rules }) {
  const [open, setOpen] = useState(false);
  if (!rules?.length) return null;
  return (
    <div className="referee-why">
      <button type="button" className="why-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span lang="hi">Kyun?</span> Why?
      </button>
      {open && (
        <ol className="why-rules">
          {rules.map((r) => (
            <li key={r.rule}>
              <p>{r.rule}</p>
              <p className="why-source">{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.source}</a> : r.source}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const numberOf = (agent, test) => agent?.numbers?.find((n) => test(n))?.value;

/**
 * When the satellite and the farmer's neighbours tell different stories, one line that puts them side by side, so a
 * verdict over "Saw no rain" doesn't look like it ignored the satellite. Only the agents' own numbers; no new claim.
 * "Satellite saw 0 mm this week; 2 neighbours within 10 km reported about 15 mm, and the Crowd agent trusted the report."
 */
export function disagreementLine(agents) {
  const sat = agents?.find((a) => a.name === 'Satellite');
  const crowd = agents?.find((a) => a.name === 'Crowd');
  if (!sat || !crowd || !['dry', 'sees_less', 'sees_more'].includes(sat.verdict)) return '';
  const satMm = numberOf(sat, (n) => n.unit === 'mm');
  const count = numberOf(crowd, (n) => /^Neighbour reports/.test(n.label));
  const median = numberOf(crowd, (n) => /^Neighbour median/.test(n.label));
  if (satMm == null || !count || median == null) return '';
  const said = { trusted: 'trusted the report', doubtful: 'doubted the report', rejected: 'rejected the report' }[crowd.verdict];
  return `Satellite saw ${satMm} mm; ${count} neighbour${count === 1 ? '' : 's'} within 10 km reported about ${median} mm${said ? `, and the Crowd agent ${said}` : ''}.`;
}

function RefereeCard({ referee, agents }) {
  const tone = refereeTone(referee);
  const forecast = forecastLine(referee?.forecastThen);
  const sources = disagreementLine(agents);
  return (
    <motion.article
      className={`referee-card tone-${tone}`}
      data-testid="referee-card"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
    >
      <p className="referee-kicker"><RefereeIcon /> Referee's decision</p>
      <p className="referee-advice">{adviceLabel(referee)}</p>
      {referee?.dryRiskPct != null && (
        <p className="referee-risk">{riskLabel(referee)}: <strong>{referee.dryRiskPct}%</strong>
          {referee.dryRisk14Pct != null && <span className="referee-risk-14"> (10-day dry spell; the Amreli plan's 14-day rule: <strong>{referee.dryRisk14Pct}%</strong>)</span>}
        </p>
      )}
      {referee?.decisionBasis === 'forecast_that_day' && referee.decisionRiskPct != null && (
        <p className="referee-risk">Forecasts that day showing a dry week: <strong>{referee.decisionRiskPct}%</strong></p>
      )}
      {reasonText(referee) && <p className="referee-reason">{reasonText(referee)}</p>}
      {sources && <p className="referee-reason referee-sources">{sources}</p>}
      {forecast && <p className="referee-forecast">Forecast made that day, 7 days: {forecast}</p>}
      {referee?.couplet && <p className="referee-couplet">“{referee.couplet}”</p>}
      <Why rules={referee?.rules} />
    </motion.article>
  );
}

/**
 * After a report is confirmed: POST /api/sabha, reveal agent cards one by one (700 ms apart),
 * the Referee card last and big, then speak speech.text.
 */
export default function MeghSabha({ report, farmerId, crop, question = 'sow', date, lang, place, onToast, alwaysFallback = false, llm = false, onSpeech, onFinished, onDemo, onJeeraDemo }) {
  const [data, setData] = useState(null);
  const [phrased, setPhrased] = useState(null);   // { for: data, agents } once the LLM rewording arrives
  const [shown, setShown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const spokenFor = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const verdictRef = useRef(null);

  useEffect(() => {
    setData(null);
    setShown(0);
    setError(null);
    if (!report) return undefined;
    let alive = true;
    setLoading(true);
    const req = { farmerId, crop, question, date, lang, place };
    (alwaysFallback ? postSabha(req, { alwaysFallback: true }) : postSabha(req))
      .then((d) => { if (alive) setData(d); })
      .catch((err) => {
        if (!alive) return;
        setError(friendlyError(err));
        notifyError(friendlyError(err), () => setAttempt((n) => n + 1));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // A new confirmed report object means a new council.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, farmerId, crop, question, date, lang, place, attempt]);

  // With an LLM key, ask for warmer agent lines in the background and swap them in when they arrive.
  // Kept apart from `data` so the reveal and the spoken advice do not restart.
  useEffect(() => {
    setPhrased(null);
    if (!data || !llm || alwaysFallback) return undefined;
    let alive = true;
    postPhrase(data)
      .then((p) => { if (alive && p?.phrasing === 'llm' && p.agents?.length === data.agents?.length) setPhrased({ for: data, agents: p.agents, next: p.next ?? null, by: p.phrasedBy ?? 'Meta AI' }); })
      .catch(() => {});   // the template lines are already on screen
    return () => { alive = false; };
  }, [data, llm, alwaysFallback]);

  const total = data ? (data.agents?.length ?? 0) + 1 : 0; // + Referee

  // Card k (1-based, Referee last) appears at k × 700 ms after the answer arrives.
  useEffect(() => {
    if (!data) return undefined;
    const timers = Array.from({ length: total }, (_, i) => setTimeout(() => setShown(i + 1), (i + 1) * REVEAL_MS));
    return () => timers.forEach(clearTimeout);
  }, [data, total]);

  // Bring the decision into view in a scrolled panel.
  useEffect(() => {
    if (data && total > 0 && shown === total) verdictRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [data, shown, total]);

  // Once the Referee is shown: speak the advice (once per answer), then tell the parent we're done.
  useEffect(() => {
    if (!data || total === 0 || shown !== total || spokenFor.current === data) return;
    spokenFor.current = data;
    const text = data.speech?.text;
    if (!text) { onFinished?.(data); return; }
    onSpeech?.(data.speech);
    Promise.resolve(speak(text, data.speech.lang ?? 'hi-IN')).finally(() => onFinished?.(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, shown, total]);

  const agents = (phrased?.for === data ? phrased.agents : data?.agents) ?? [];
  const refereeShown = data && shown >= total;

  return (
    <div className="sabha">
      <h2 className="panel-title">Megh Sabha</h2>
      <p className="panel-sub">The council of the clouds weighs every source, then decides.</p>
      {!report && (
        <div className="sabha-empty">
          <p>The council meets once the farmer reports rain or asks what to do.</p>
          <ol>
            <li>On the phone, type or speak anything: “do ghante tez baarish hui”, “gehun mein sinchai karun?”, “ole gire”.</li>
            <li>Say “haan” when MEGHNAAD reads a rain report back.</li>
          </ol>
          {(onDemo || onJeeraDemo) && (
            <div className="sabha-demos">
              {/* the top bar has "Watch the demo" from 768px up; the panel repeats it only on phones, where the bar folds it away */}
              {onDemo && <button type="button" className="btn btn-secondary sabha-demo sabha-demo--watch" onClick={onDemo}>Watch the demo</button>}
              {onJeeraDemo && <button type="button" className="btn btn-secondary sabha-demo" onClick={onJeeraDemo}><span lang="hi">Kal jeera boun?</span></button>}
            </div>
          )}
        </div>
      )}
      {loading && (
        <div className="sabha-skeleton" role="status" aria-label="Calling the council">
          {[0, 1, 2, 3].map((i) => <span key={i} className="skel-card" />)}
        </div>
      )}
      {error && (
        // the toast's retry is gone after a few seconds; the panel keeps its own
        <div className="sabha-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-quiet" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {data?.placeholder && <p className="sabha-note">Sample answers: the server is not reachable, so these are not for today.</p>}
      <div className="sabha-cards">
        {agents.slice(0, Math.min(shown, agents.length)).map((a, i) => <AgentCard key={`${a.name}-${i}`} agent={a} />)}
        {refereeShown && data.referee?.warnings?.map((w) => (
          <p key={w} className={`sabha-warning tone-${warningFor(w).tone}`} role="alert">{warningFor(w).text}</p>
        ))}
        {refereeShown && <div ref={verdictRef} className="verdict-dock"><RefereeCard referee={data.referee} agents={data.agents} /></div>}
      </div>
      {refereeShown && phrased?.for === data && (
        <div className="sabha-meta">
          {phrased.next && <p className="sabha-next"><span className="sabha-meta-tag">Next steps · {phrased.by}</span>{phrased.next}</p>}
          <p className="sabha-meta-note">Agent lines worded by {phrased.by}; every number checked against the agents&rsquo; own. The decision is the Referee&rsquo;s, not the AI&rsquo;s.</p>
        </div>
      )}
      {refereeShown && data.speech?.text && (
        <>
          <blockquote className="sabha-speech" lang={data.speech.lang}>“{data.speech.text}”</blockquote>
          <button type="button" className="btn-quiet hear-again" onClick={() => speak(data.speech.text, data.speech.lang ?? 'hi-IN')}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Z" fill="currentColor" /></svg>
            Hear it again
          </button>
        </>
      )}
      <p className="sr-only" role="status">{refereeShown ? `Referee's decision: ${adviceLabel(data.referee)}${data.referee?.dryRiskPct != null ? `, dry-spell risk ${data.referee.dryRiskPct}%` : ''}` : ''}</p>
    </div>
  );
}
