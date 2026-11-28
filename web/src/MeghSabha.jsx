import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { postSabha } from './api.js';
import { speak } from './voice.js';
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

const humanVerdict = (v) => {
  const t = String(v ?? '').replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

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
        <span className={`agent-icon agent-${String(agent.name).toLowerCase()}`}>{Icon ? <Icon /> : null}</span>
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

function RefereeCard({ referee }) {
  const tone = refereeTone(referee);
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
        <p className="referee-risk">Dry-spell risk <strong>{referee.dryRiskPct}%</strong></p>
      )}
      {referee?.couplet && <p className="referee-couplet"><em>{referee.couplet}</em></p>}
    </motion.article>
  );
}

/**
 * After a report is confirmed: POST /api/sabha, reveal agent cards one by one (700 ms apart),
 * the Referee card last and big, then speak speech.text.
 */
export default function MeghSabha({ report, farmerId, crop, question = 'sow', date, onToast, alwaysFallback = false, onSpeech, onFinished, onDemo }) {
  const [data, setData] = useState(null);
  const [shown, setShown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const spokenFor = useRef(null);
  const verdictRef = useRef(null);

  useEffect(() => {
    setData(null);
    setShown(0);
    setError(null);
    if (!report) return undefined;
    let alive = true;
    setLoading(true);
    const req = { farmerId, crop, question, date };
    (alwaysFallback ? postSabha(req, { alwaysFallback: true }) : postSabha(req))
      .then((d) => { if (alive) setData(d); })
      .catch((err) => {
        if (!alive) return;
        setError(friendlyError(err)); // shown inline in the panel, so no toast as well
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // A new confirmed report object means a new council.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, farmerId, crop, question, date]);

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

  const agents = data?.agents ?? [];
  const refereeShown = data && shown >= total;

  return (
    <div className="sabha">
      <h2 className="panel-title">Megh Sabha</h2>
      <p className="panel-sub">The council of the clouds weighs every source, then decides.</p>
      {!report && (
        <div className="sabha-empty">
          <p>The council meets once a report is confirmed.</p>
          <ol>
            <li>Press <kbd>2</kbd> on the phone for a heavy-rain missed call.</li>
            <li>Answer with <kbd>Enter</kbd>, then speak or type each answer.</li>
            <li>Say “haan” to the read-back.</li>
          </ol>
          {onDemo && <button type="button" className="btn btn-secondary sabha-demo" onClick={onDemo}>Watch the demo</button>}
        </div>
      )}
      {loading && (
        <div className="sabha-skeleton" role="status" aria-label="Calling the council">
          {[0, 1, 2, 3].map((i) => <span key={i} className="skel-card" />)}
        </div>
      )}
      {error && <p className="sabha-error" role="alert">{error}</p>}
      {data?.placeholder && <p className="sabha-note">Placeholder agents: the real ones arrive with backend B2.</p>}
      <div className="sabha-cards">
        {agents.slice(0, Math.min(shown, agents.length)).map((a, i) => <AgentCard key={`${a.name}-${i}`} agent={a} />)}
        {refereeShown && <div ref={verdictRef} className="verdict-dock"><RefereeCard referee={data.referee} /></div>}
      </div>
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
