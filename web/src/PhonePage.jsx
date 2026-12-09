// Pages for phones in someone's hand, opened from a link or a QR code:
//   #/r      a farmer reports today's rain from the field
//   #/judge  the same, from a judge's phone in the hall (shown in its own colour on the big map)
//   #/vote   Beat the Sabha: vote sow or wait on a real past day
import { useEffect, useState } from 'react';
import { getConfig, getPlaces, getNearPlace } from './api.js';
import { hasRecognition, listen, setVoiceConfig, speak } from './voice.js';
import { castVote, getVote, onServerEvent, sendPhoneReport, postPhoto, shrinkPhoto } from './stageApi.js';

const NAMES = { 'hi-IN': 'हिन्दी', 'gu-IN': 'ગુજરાતી', 'en-IN': 'English', 'ta-IN': 'தமிழ்', 'kn-IN': 'ಕನ್ನಡ', 'te-IN': 'తెలుగు',
  'mr-IN': 'मराठी', 'bn-IN': 'বাংলা', 'ml-IN': 'മലയാളം', 'pa-IN': 'ਪੰਜਾਬੀ', 'od-IN': 'ଓଡ଼ିଆ' };
const SAY = {
  'hi-IN': 'बोलिए: आज कितनी बारिश हुई, कितनी देर, और मिट्टी कितनी गीली है। बोतल गेज है तो बताइए कितने निशान तक पानी है। बारिश नहीं हुई तो वह भी बताइए।',
  'gu-IN': 'બોલો: આજે કેટલો વરસાદ પડ્યો, કેટલી વાર, અને જમીન કેટલી ભીની છે. વરસાદ ન પડ્યો હોય તો પણ કહો.',
  'en-IN': 'Say how much it rained today, for how long, and how wet the soil is. Have a bottle gauge? Say how many marks. No rain today? Say that too.',
};
const PRIVACY = {
  'hi-IN': 'आपकी रिपोर्ट सार्वजनिक नक्शे पर लगभग 1 किमी तक दिखेगी। नाम या फ़ोन नंबर नहीं रखा जाता।',
  'en-IN': 'Your report shows on a public map, to about 1 km. No name or phone number is kept.',
};

function PhoneShell({ title, children }) {
  useEffect(() => { document.title = `${title} · MEGHNAAD`; }, [title]);
  return (
    <div className="phonepage">
      <header className="pp-head"><span className="wordmark">MEGHNAAD</span> <span className="wordmark-hi" lang="hi">मेघनाद</span></header>
      <main className="pp-main">{children}</main>
    </div>
  );
}

function Reporter({ source }) {
  const [langs, setLangs] = useState(['hi-IN', 'gu-IN', 'en-IN']);
  const [lang, setLang] = useState(() => { try { return localStorage.getItem('meghnaad-pp-lang') || 'hi-IN'; } catch { return 'hi-IN'; } });
  const [place, setPlace] = useState(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);       // 'gps' | 'listen' | 'send'
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    getConfig().then((cfg) => {
      setVoiceConfig(cfg);
      if (cfg?.languages?.length) setLangs(cfg.languages.map((l) => l.code));
    });
  }, []);
  useEffect(() => { try { localStorage.setItem('meghnaad-pp-lang', lang); } catch { /* storage blocked */ } }, [lang]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(() => getPlaces(q.trim()).then((r) => setFound(Array.isArray(r) ? r.slice(0, 6) : r?.places?.slice(0, 6) ?? [])).catch(() => setFound([])), 300);
    return () => clearTimeout(t);
  }, [q]);

  const useGps = () => {
    if (!navigator.geolocation) { setErr('This phone cannot share its location. Type your village instead.'); return; }
    setBusy('gps');
    setErr(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => getNearPlace(pos.coords.latitude, pos.coords.longitude)
        .then((p) => setPlace({ name: p.name, lat: p.lat, lon: p.lon, district: p.district, state: p.state }))
        .catch((e) => setErr(e.message))
        .finally(() => setBusy(null)),
      () => { setBusy(null); setErr('Location was not shared. Type your village instead.'); },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };

  const speakNow = async () => {
    setBusy('listen');
    setErr(null);
    try {
      const said = await listen(lang, { onInterim: (t) => setText(t) });
      if (said) setText(said);
    } catch (e) {
      setErr(e.message || 'Could not hear that. Try again, or type it.');
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!place) { setErr('Choose your village first.'); return; }
    if (!text.trim()) { setErr('Say or type what the rain was like.'); return; }
    setBusy('send');
    setErr(null);
    try {
      setDone(await sendPhoneReport({ text: text.trim(), lang, place, source }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    const r = done.report;
    return (
      <PhoneShell title="Report sent">
        <h1 className="pp-title">Sent. Thank you.</h1>
        {/* No reply box here, so the read-back's closing "Sahi hai?" is left off. */}
        {done.readBack && <p className="pp-read">{done.readBack.replace(/\s*(sahi hai|is that right|બરાબર છે)\?\s*$/i, '.').replace(/\.\.$/, '.')}</p>}
        <p className="pp-line">{r.village}: {r.noRain ? 'no rain today' : r.rainMm == null ? 'rain amount not clear' : `${r.rainMm} mm`}</p>
        {done.crowd?.neighbours > 0 && <p className="pp-note">{done.crowd.neighbours} other {done.crowd.neighbours === 1 ? 'report' : 'reports'} within 10 km today, middle value {done.crowd.medianMm} mm.</p>}
        <button type="button" className="btn btn-primary btn-lg" onClick={() => { setDone(null); setText(''); }}>Send another</button>
      </PhoneShell>
    );
  }

  return (
    <PhoneShell title={source === 'judge' ? 'Report the rain (judges)' : 'Report today’s rain'}>
      <h1 className="pp-title">{source === 'judge' ? 'Be a rain sensor' : 'Aaj ki baarish batayein'}</h1>
      <p className="pp-note">{source === 'judge' ? 'Tell MEGHNAAD about the rain where you are now (or that it is dry). Your report lands on the big screen.' : 'Report today’s rain in your village. It helps every farmer near you decide when to sow.'}</p>

      <fieldset className="pp-step">
        <legend>1 · Language</legend>
        <div className="pp-chips">
          {langs.map((c) => <button key={c} type="button" className="pp-chip" aria-pressed={lang === c} onClick={() => setLang(c)}>{NAMES[c] ?? c}</button>)}
        </div>
      </fieldset>

      <fieldset className="pp-step">
        <legend>2 · Village</legend>
        {place ? (
          <p className="pp-line">{place.name}{place.district ? `, ${place.district}` : ''} <button type="button" className="btn-quiet" onClick={() => setPlace(null)}>Change</button></p>
        ) : (
          <>
            <button type="button" className="btn btn-lg" onClick={useGps} disabled={busy === 'gps'}>{busy === 'gps' ? 'Finding you…' : 'Use my location'}</button>
            <label className="pp-label" htmlFor="pp-q">or type your village</label>
            <input id="pp-q" className="pp-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chital, Amreli" autoComplete="off" />
            {found.length > 0 && (
              <ul className="pp-found">
                {found.map((p) => (
                  <li key={`${p.name}-${p.lat}-${p.lon}`}>
                    <button type="button" onClick={() => { setPlace({ name: p.name, lat: p.lat, lon: p.lon, district: p.district, state: p.state }); setQ(''); }}>
                      {p.name}{p.district ? `, ${p.district}` : ''}{p.state ? `, ${p.state}` : ''}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </fieldset>

      <fieldset className="pp-step">
        <legend>3 · The rain</legend>
        <p className="pp-note" lang={lang}>{SAY[lang] ?? SAY['en-IN']}</p>
        {hasRecognition() && (
          <button type="button" className="btn btn-lg pp-mic" onClick={speakNow} disabled={busy === 'listen'}>{busy === 'listen' ? 'Listening…' : 'Tap and speak'}</button>
        )}
        <label className="pp-label" htmlFor="pp-text">{hasRecognition() ? 'or type it' : 'Type it'}</label>
        <textarea id="pp-text" className="pp-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} lang={lang} />
      </fieldset>

      {err && <p className="pp-error" role="alert">{err}</p>}
      <button type="button" className="btn btn-primary btn-lg pp-send" onClick={send} disabled={busy === 'send'}>{busy === 'send' ? 'Sending…' : 'Send report'}</button>
      <p className="pp-note">{PRIVACY[lang] ?? PRIVACY['en-IN']}</p>
      {source === 'field' && <p className="pp-note"><a href="#/doctor">Sick leaves or pests? Check a photo with the crop doctor →</a></p>}
    </PhoneShell>
  );
}

const ADVICE = { wait: 'WAIT', sow: 'SOW', too_dry: 'WAIT: soil too dry' };

function VotePhone() {
  const [v, setV] = useState(null);
  const [mine, setMine] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    getVote().then(setV).catch((e) => setErr(e.message));
    return onServerEvent('vote', setV);
  }, []);
  const r = v?.round;
  useEffect(() => { setMine(null); }, [r?.id]);
  const vote = async (choice) => {
    setErr(null);
    try { setV(await castVote(r.id, choice)); setMine(choice); } catch (e) { setErr(e.message); }
  };
  return (
    <PhoneShell title="Beat the Sabha">
      <h1 className="pp-title">Beat the Sabha</h1>
      {!r && <p className="pp-note">No vote is open yet. Keep this page open: the question appears here.</p>}
      {r && (
        <>
          <p className="pp-read">{r.question.text}</p>
          {!r.revealed ? (
            <div className="pp-vote">
              <button type="button" className="pp-vote-btn is-sow" aria-pressed={mine === 'sow'} onClick={() => vote('sow')}>Sow</button>
              <button type="button" className="pp-vote-btn is-wait" aria-pressed={mine === 'wait'} onClick={() => vote('wait')}>Wait</button>
            </div>
          ) : null}
          {mine && !r.revealed && <p className="pp-note">You said {mine}. You can change it until the answer is shown. Watch the big screen.</p>}
          {r.revealed && r.outcome && (
            <>
              <p className="pp-line"><b>What happened:</b> {r.outcome.text}</p>
              <p className="pp-line"><b>MEGHNAAD:</b> {ADVICE[r.outcome.meghnaad] ?? r.outcome.meghnaad}{mine ? ` · you said ${mine}` : ''}</p>
            </>
          )}
        </>
      )}
      {err && <p className="pp-error" role="alert">{err}</p>}
    </PhoneShell>
  );
}



// The side desk's crop doctor: a photo of the sick leaf, the farmer's words, a likely problem and safe first steps.
const DOCTOR_SAY = {
  'hi-IN': 'पत्ते, फल या कीड़े की साफ़ फ़ोटो लीजिए, दिन की रोशनी में। चाहें तो बोलिए: क्या दिख रहा है, कब से।',
  'gu-IN': 'પાન, ફળ કે જીવાતનો સ્પષ્ટ ફોટો દિવસના પ્રકાશમાં લો. ઇચ્છો તો બોલો: શું દેખાય છે, ક્યારથી.',
  'en-IN': 'Take a clear photo of the leaf, fruit or pest in daylight. If you like, say what you see and since when.',
};
const CONFIDENCE = { low: 'Not sure', medium: 'Likely', high: 'Very likely' };

function Doctor() {
  const [lang, setLang] = useState(() => { try { return localStorage.getItem('meghnaad-pp-lang') || 'hi-IN'; } catch { return 'hi-IN'; } });
  const [photo, setPhoto] = useState(null);       // data URL
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(null);         // 'photo' | 'listen' | 'send'
  const [err, setErr] = useState(null);
  const [out, setOut] = useState(null);

  useEffect(() => { getConfig().then((cfg) => setVoiceConfig(cfg)); }, []);
  useEffect(() => { try { localStorage.setItem('meghnaad-pp-lang', lang); } catch { /* storage blocked */ } }, [lang]);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy('photo');
    setErr(null);
    try { setPhoto(await shrinkPhoto(file)); } catch (x) { setErr(x.message); } finally { setBusy(null); }
  };
  const speakNow = async () => {
    setBusy('listen');
    setErr(null);
    try { const said = await listen(lang, { onInterim: (t) => setWords(t) }); if (said) setWords(said); } catch (x) { setErr(x.message || 'Could not hear that. Type it instead.'); } finally { setBusy(null); }
  };
  const send = async () => {
    if (!photo) { setErr('Take or choose a photo first.'); return; }
    setBusy('send');
    setErr(null);
    try {
      setOut(await postPhoto({ image: photo.split(',')[1], words: words.trim(), lang }));
    } catch (x) {
      setErr(/key not set/i.test(x.message) ? 'The photo check needs the AI key on this server. Call the Kisan Call Centre on 1800-180-1551.' : x.message);
    } finally { setBusy(null); }
  };

  if (out) {
    return (
      <PhoneShell title="Crop doctor">
        <h1 className="pp-title">{out.problem ?? 'Not sure from this photo'}</h1>
        <p className="pp-note">{CONFIDENCE[out.confidence] ?? 'Not sure'}{out.crop ? ` · ${out.crop}` : ''}</p>
        {photo && <img className="doc-photo" src={photo} alt="Your photo" />}
        {out.signs && <p className="pp-line">{out.signs}</p>}
        {out.steps?.length > 0 && <ol className="doc-steps">{out.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
        <p className="pp-read" lang={lang}>{out.answer}</p>
        <button type="button" className="btn btn-lg" onClick={() => speak(out.answer, lang)}>Listen</button>
        <p className="pp-note">{out.sources?.join(' ')}</p>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => { setOut(null); setPhoto(null); setWords(''); }}>Check another photo</button>
      </PhoneShell>
    );
  }
  return (
    <PhoneShell title="Crop doctor">
      <h1 className="pp-title">Crop doctor</h1>
      <p className="pp-note" lang={lang}>{DOCTOR_SAY[lang] ?? DOCTOR_SAY['en-IN']}</p>
      <fieldset className="pp-step">
        <legend>1 · Language</legend>
        <div className="pp-chips">
          {['hi-IN', 'gu-IN', 'en-IN'].map((c) => <button key={c} type="button" className="pp-chip" aria-pressed={lang === c} onClick={() => setLang(c)}>{NAMES[c]}</button>)}
        </div>
      </fieldset>
      <fieldset className="pp-step">
        <legend>2 · Photo</legend>
        {photo && <img className="doc-photo" src={photo} alt="Your photo" />}
        <label className="btn btn-lg doc-pick">
          {busy === 'photo' ? 'Opening…' : photo ? 'Change photo' : 'Take or choose a photo'}
          <input type="file" accept="image/*" capture="environment" onChange={pick} hidden />
        </label>
      </fieldset>
      <fieldset className="pp-step">
        <legend>3 · What you see (optional)</legend>
        {hasRecognition() && <button type="button" className="btn btn-lg pp-mic" onClick={speakNow} disabled={busy === 'listen'}>{busy === 'listen' ? 'Listening…' : 'Tap and speak'}</button>}
        <textarea className="pp-input" rows={2} value={words} onChange={(e) => setWords(e.target.value)} lang={lang} aria-label="What you see" />
      </fieldset>
      {err && <p className="pp-error" role="alert">{err}</p>}
      <button type="button" className="btn btn-primary btn-lg pp-send" onClick={send} disabled={busy === 'send'}>{busy === 'send' ? 'Looking at the photo…' : 'Check the photo'}</button>
      <p className="pp-note">A likely problem and safe first steps, never a pesticide or dose. Confirm at your KVK or the Kisan Call Centre, 1800-180-1551.</p>
    </PhoneShell>
  );
}

// A printable scale for the bottle gauge. CSS millimetres are exact on paper when printed at 100% ("Actual size").
const STEPS = [
  ['Take a 1-2 litre plastic bottle with straight sides.', 'सीधी दीवार वाली 1-2 लीटर की प्लास्टिक बोतल लीजिए।'],
  ['Cut off the top where the sides stop curving.', 'ऊपर का हिस्सा वहाँ से काटिए जहाँ से बोतल सीधी शुरू होती है।'],
  ['Turn the top upside down and push it in as a funnel. Its rim must be as wide as the bottle.', 'कटे हिस्से को उल्टा करके कीप की तरह अंदर फँसाइए। उसका मुँह बोतल जितना चौड़ा हो।'],
  ['Cut out the strip and tape it on the straight side, with 0 at the bottom.', 'पट्टी काटकर बोतल के सीधे हिस्से पर चिपकाइए, 0 नीचे की तरफ़।'],
  ['Pour water up to the 0 line. That water stays: it fills the uneven bottom.', '0 की लाइन तक पानी भरिए। यह पानी हमेशा रहेगा, यह तली को बराबर करता है।'],
  ['Keep it in the open, away from roofs and trees. After rain, say how many marks: "bottle mein 3 nishaan". Each mark is 10 mm of rain.', 'खुली जगह रखिए, छत और पेड़ से दूर। बारिश के बाद बोलिए: "बोतल में 3 निशान"। हर निशान = 10 मिमी बारिश।'],
  ['Empty it back down to 0 after each reading.', 'हर बार पढ़ने के बाद पानी 0 तक वापस कर दीजिए।'],
];

function GaugeScale() {
  const marks = Array.from({ length: 31 }, (_, i) => i * 5);         // 0-150 mm, a tick every 5 mm
  return (
    <PhoneShell title="Bottle rain gauge">
      <div className="gauge-print">
        <div className="gauge-text">
          <h1 className="pp-title">The ₹20 bottle rain gauge</h1>
          <p className="pp-note">Print this page at 100% (“Actual size”). The bar below must measure exactly 10 cm.</p>
          <div className="gauge-check" aria-label="10 centimetre check bar"><span>10 cm</span></div>
          <ol className="gauge-steps">
            {STEPS.map(([en, hi]) => <li key={en}>{en}<br /><span lang="hi">{hi}</span></li>)}
          </ol>
          <button type="button" className="btn btn-primary btn-lg gauge-print-btn" onClick={() => window.print()}>Print</button>
        </div>
        <div className="gauge-strip" aria-label="Scale strip, 0 to 15 marks">
          {marks.map((v) => (
            <div key={v} className={`gs-tick${v % 10 ? '' : ' is-major'}`} style={{ bottom: `${v}mm` }}>
              {v % 10 === 0 && <span className="gs-label">{v / 10}<small>{v} mm</small></span>}
            </div>
          ))}
          <span className="gs-zero">0: fill to here first</span>
        </div>
      </div>
    </PhoneShell>
  );
}

export default function PhonePage({ kind }) {
  if (kind === 'gauge') return <GaugeScale />;
  if (kind === 'doctor') return <Doctor />;
  return kind === 'vote' ? <VotePhone /> : <Reporter source={kind} />;
}
