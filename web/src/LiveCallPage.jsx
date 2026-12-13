// #/call: the phone line on the big screen. Before a call it shows the number to dial from any phone; during a call
// it shows the conversation as it happens: what the caller said, what MEGHNAAD says while it works, and its answer.
// It never shows the caller's number, and a call about a life in danger is never shown (the server sends none).
import { useEffect, useRef, useState } from 'react';
import { onServerEvent } from './stageApi.js';

const MAX_LINES = 8;
const KEY_STORE = 'meghnaad-line-key';

// #/call?key=<hook key> once on the stage laptop: the key is kept in this browser and taken out of the address bar, and the
// page can then ask MEGHNAAD to call a farmer. Without it the page only watches.
function lineKey() {
  const m = window.location.hash.match(/[?&]key=([^&]+)/);
  if (m) {
    try { localStorage.setItem(KEY_STORE, decodeURIComponent(m[1])); } catch { /* private mode */ }
    window.history.replaceState(null, '', '#/call');
  }
  try { return localStorage.getItem(KEY_STORE); } catch { return null; }
}

function CallFarmer({ hookKey }) {
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = async (ev) => {
    ev.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/phone/exotel/${encodeURIComponent(hookKey)}/alert`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to }) });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok ? 'Calling now. The alert plays when the farmer picks up.' : (j.error ?? `Could not call (${r.status})`));
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="lc-dial" onSubmit={go}>
      <label htmlFor="lc-to">MEGHNAAD calls a farmer with today's rain alert</label>
      <input id="lc-to" type="tel" inputMode="numeric" autoComplete="off" placeholder="10-digit mobile" value={to} onChange={(e) => setTo(e.target.value)} />
      <button type="submit" disabled={busy || to.replace(/\D/g, '').length < 10}>{busy ? 'Calling…' : 'Call'}</button>
      {msg && <span className="lc-dial-msg">{msg}</span>}
    </form>
  );
}

export default function LiveCallPage() {
  const [number, setNumber] = useState(null);
  const [status, setStatus] = useState('idle');      // idle | live | ended
  const [village, setVillage] = useState(null);
  const [lines, setLines] = useState([]);            // { who: 'caller' | 'meghnaad' | 'filler', text, key }
  const [thinking, setThinking] = useState(false);
  const seq = useRef(0);
  const bottom = useRef(null);
  const [hookKey] = useState(lineKey);

  useEffect(() => {
    fetch('/api/config').then((r) => r.json()).then((c) => setNumber(c.phoneNumber ?? null)).catch(() => {});
  }, []);

  // Heard in the background (observations.js): a note when noted, another when the checks confirm it.
  const noted = useRef(new Map());
  useEffect(() => onServerEvent('observation', (o) => {
    const kind = { rain: 'rain', hail: 'hail', flood: 'flooding', no_rain: 'no rain', pest: 'pests' }[o.kind] ?? o.kind;
    const before = noted.current.get(o.id);
    if (before === o.status) return;
    noted.current.set(o.id, o.status);
    const text = o.status === 'confirmed' ? `Confirmed: ${kind} at ${o.village}${o.checks?.modelMm != null ? ` (model ${o.checks.modelMm} mm)` : ''}${o.answers?.some((a) => a.yes) ? ', a neighbour said yes' : ''}. On the rain map.`
      : o.status === 'doubtful' ? `Not confirmed: ${kind} at ${o.village}.`
        : `Heard in the background: ${kind} at ${o.village}. Checking${o.asked ? `, asking ${o.asked} neighbour${o.asked > 1 ? 's' : ''}` : ''}…`;
    setLines((ls) => [...ls, { who: 'note', text, key: seq.current++ }].slice(-MAX_LINES));
  }), []);

  useEffect(() => onServerEvent('call', (e) => {
    const add = (who, text) => setLines((ls) => [...ls, { who, text, key: seq.current++ }].slice(-MAX_LINES));
    if (e.phase === 'start') { setStatus('live'); setVillage(e.village ?? null); setLines([]); setThinking(false); return; }
    if (e.phase === 'end') { setStatus('ended'); setThinking(false); return; }
    setStatus('live');
    if (e.village) setVillage(e.village);
    if (e.phase === 'heard') { add('caller', e.heard); setThinking(true); return; }
    // "(MEGHNAAD called the farmer)": a note, not something the caller said.
    if (String(e.heard ?? '').startsWith('(')) { setLines((ls) => [...ls, { who: 'note', text: e.heard.replace(/^\(|\)$/g, ''), key: seq.current++ }, { who: 'meghnaad', text: e.answer, key: seq.current++ }].slice(-MAX_LINES)); setThinking(false); return; }
    if (e.phase === 'filler') { add('filler', e.text); return; }
    // Something MEGHNAAD did, not said: "Call-back set: day after tomorrow, 8:00".
    if (e.phase === 'action') { add('note', e.text); return; }
    // An answer (or an older event without a phase): the caller's words come first if they weren't shown yet.
    setLines((ls) => {
      const shown = [...ls].reverse().find((l) => l.who === 'caller')?.text === e.heard;
      const next = shown ? ls : [...ls, { who: 'caller', text: e.heard, key: seq.current++ }];
      return [...next, { who: 'meghnaad', text: e.answer, key: seq.current++ }].slice(-MAX_LINES);
    });
    setThinking(false);
  }), []);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [lines, thinking]);

  return (
    <main className="lc">
      <header className="lc-head">
        <div>
          <p className="lc-kicker">MEGHNAAD · phone line</p>
          <h1 className="lc-number">{number ?? 'Phone line'}</h1>
          <p className="lc-sub">Any phone, even a ₹1,000 keypad phone. No app, no data. Speak Hindi, English, Gujarati, Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi or Odia.</p>
        </div>
        <p className={`lc-status is-${status}`} aria-live="polite">
          <span className="lc-dot" />
          {status === 'live' ? `On a call${village ? ` · ${village}` : ''}` : status === 'ended' ? 'Call ended' : 'Waiting for a call'}
        </p>
      </header>

      <section className="lc-talk" aria-live="polite">
        {!lines.length && (
          <p className="lc-empty">
            {status === 'live' ? 'MEGHNAAD is greeting the caller…' : 'Call the number and ask anything: "kal baarish hogi?", "meri bhains bimar hai", "moongfali boun?"'}
          </p>
        )}
        {lines.map((l) => (
          <div key={l.key} className={`lc-line is-${l.who}`}>
            {l.who !== 'note' && <span className="lc-who">{l.who === 'caller' ? 'Caller' : 'MEGHNAAD'}</span>}
            <p>{l.who === 'caller' ? `“${l.text}”` : l.text}</p>
          </div>
        ))}
        {thinking && <div className="lc-line is-thinking"><span className="lc-who">MEGHNAAD</span><p>…</p></div>}
        <div ref={bottom} />
      </section>

      {hookKey && <CallFarmer hookKey={hookKey} />}
      <footer className="lc-foot">
        Heard by Sarvam speech-to-text, answered by the same rules, forecasts and Megh Sabha as the app, spoken back in Sarvam's voice. The caller's number never leaves the server.
      </footer>
    </main>
  );
}
