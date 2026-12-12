// #/speechtest: the real-speech test. A tester reads each sentence aloud on a phone, in the noise it will meet;
// the page sends the printed sentence and the heard one to /api/ask and keeps score. "Save" stores the run on the
// server (GET /api/speechtest lists the runs), so the score in the deck is a measured one.
import { useState } from 'react';
import { listen } from './voice.js';
import { SENTENCES, scoreOne, summarise } from './speechTest.js';

const CONDITIONS = ['quiet room', 'hall noise', 'outdoors', 'phone speaker'];

async function intentOf(text, lang) {
  const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ farmerId: 'speechtest', text, lang }) });
  if (!res.ok) throw new Error(`server ${res.status}`);
  return (await res.json()).intent;
}

export default function SpeechTestPage() {
  const [i, setI] = useState(0);
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [condition, setCondition] = useState(CONDITIONS[1]);
  const [saved, setSaved] = useState(null);
  const s = SENTENCES[i];
  const done = i >= SENTENCES.length;
  const sum = summarise(results);

  const record = async (heard) => {
    setBusy(true); setErr(null);
    try {
      const [typed, spoken] = await Promise.all([intentOf(s.text, s.lang), heard ? intentOf(heard, s.lang) : Promise.resolve(null)]);
      setResults((rs) => [...rs, scoreOne(s, heard, typed, spoken)]);
      setI((n) => n + 1);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const speak = async () => {
    setBusy(true); setErr(null);
    let heard = '';
    try { heard = await listen(s.lang, {}); } catch (e) { if (e?.code !== 'Silence') { setErr(e?.message ?? 'microphone problem'); setBusy(false); return; } }
    await record(heard);
  };
  const save = async () => {
    setErr(null);
    const res = await fetch('/api/speechtest', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ condition, device: navigator.userAgent.slice(0, 120), results }) }).catch(() => null);
    if (res?.ok) setSaved(await res.json()); else setErr('could not save the run');
  };

  return (
    <main className="st">
      <h1>MEGHNAAD real-speech test</h1>
      <label className="st-cond">Where are you?{' '}
        <select value={condition} onChange={(e) => setCondition(e.target.value)} disabled={results.length > 0}>
          {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      {!done ? (
        <section className="st-card">
          <p className="st-n">{i + 1} / {SENTENCES.length} · {s.lang === 'gu-IN' ? 'ગુજરાતી' : 'हिन्दी'}</p>
          <p className="st-say" lang={s.lang}>{s.text}</p>
          <div className="st-btns">
            <button type="button" className="st-mic" onClick={speak} disabled={busy}>{busy ? 'Listening…' : 'Tap, then read it aloud'}</button>
            <button type="button" onClick={() => record('')} disabled={busy}>Skip</button>
          </div>
          {results.at(-1) && (
            <p className={`st-last ${results.at(-1).ok ? 'is-ok' : 'is-bad'}`} lang={results.at(-1).lang}>
              Last: heard “{results.at(-1).heard || '(nothing)'}” → {results.at(-1).got ?? '-'} {results.at(-1).ok ? '✓' : `✗ (printed: ${results.at(-1).expect})`}
            </p>
          )}
        </section>
      ) : (
        <section className="st-card">
          <p className="st-say">Done: {sum.ok} of {sum.n} sorted the same spoken as printed ({sum.pct}%).</p>
          {Object.entries(sum.byLang).map(([l, v]) => <p key={l}>{l}: {v.ok}/{v.n} ({v.pct}%), transcript closeness {v.closeness}</p>)}
          {saved ? <p className="st-last is-ok">Saved as run {saved.id}.</p> : <button type="button" className="st-mic" onClick={save}>Save this run</button>}
          <ol className="st-fails">
            {results.filter((r) => !r.ok).map((r) => <li key={r.said} lang={r.lang}>{r.said} → heard “{r.heard || '(nothing)'}” ({r.got ?? '-'} instead of {r.expect})</li>)}
          </ol>
        </section>
      )}
      {err && <p className="st-err" role="alert">{err}</p>}
      <p className="st-note">Chrome or Edge. Read naturally, at the distance and noise MEGHNAAD will meet.</p>
    </main>
  );
}
