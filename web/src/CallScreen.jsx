import { useEffect, useReducer, useRef, useState } from 'react';
import { callReducer, initialCallState, promptFor, needsListen, shouldSwitch } from './callFlow.js';
import { speak, listen, stopSpeaking, LISTEN_CAP_MS } from './voice.js';
import { fillerFor, FIRST_MS, LONG_MS } from './filler.js';
import { postReport, postAsk, postTranslate } from './api.js';
import { FARMER, offeredLanguages } from './farmer.js';
import { DEMO } from './demoScript.js';
import { friendlyError } from './errors.js';
import LocationPicker from './LocationPicker.jsx';
import { callKeyAction, isTypingTarget, formatClock } from './shortcuts.js';

const LANG_KEY = 'meghnaad-call-lang';
const savedLang = () => {
  try { return localStorage.getItem(LANG_KEY) || FARMER.lang; } catch { return FARMER.lang; }
};

const IN_CALL = new Set(['open', 'routing', 'answer', 'asking', 'clarify', 'readBack', 'whichPart', 'submitting']);
// A new chat can start from any quiet phone.
const CAN_START = new Set(['idle', 'confirmed', 'ended', 'error', 'deciding', 'bye']);

/**
 * The farmer's phone: a plain chat. Type or speak anything; MEGHNAAD answers (aloud too). With `demo` =
 * { id, listen }, Run Demo drives it as a call: the scripted listen stands in for the mic, the call starts
 * itself, and every API call falls back to mocks so it can never fail.
 */
const LANG_NAMES = { 'hi-IN': 'Hindi', 'gu-IN': 'Gujarati', 'en-IN': 'English' };

export default function CallScreen({ date, languages, place, onPlace, onReport, onConfirmed, onAsk, onStart, onLang, onToast, onCaption, onPhase, demo = null }) {
  const [state, dispatch] = useReducer(callReducer, { farmerId: FARMER.id, lang: savedLang() }, initialCallState);
  const [bubbles, setBubbles] = useState([]); // { id, who: 'meghnaad' | 'farmer', text, lang }
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const sentSeq = useRef(0);
  const askedSeq = useRef(0);
  const decidedSeq = useRef(-1);
  const confirmedSeq = useRef(-1);
  const logRef = useRef(null);
  const listenCtrl = useRef(null);
  // Set when the browser can't listen (no mic, no speech service): the call carries on by typing.
  const [voiceProblem, setVoiceProblem] = useState(null);
  const voiceProblemRef = useRef(null);
  const [voiceNote, setVoiceNote] = useState(null);
  const [typed, setTyped] = useState('');
  const [waiting, setWaiting] = useState(null);           // the "one moment" line while an answer is on its way
  const fillerTimers = useRef([]);
  const clearFillers = () => { fillerTimers.current.forEach(clearTimeout); fillerTimers.current = []; setWaiting(null); };
  const [answeredAt, setAnsweredAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const demoRef = useRef(demo);
  demoRef.current = demo;
  const apiOpts = () => (demoRef.current ? { alwaysFallback: true } : undefined);
  const caption = (who, text) => { if (demoRef.current) onCaption?.({ who, text }); };

  // Upsert by id so a StrictMode double-run never duplicates a bubble.
  const answeredRef = useRef(null);
  const addBubble = (b) => setBubbles((bs) => (bs.some((x) => x.id === b.id) ? bs : [...bs, {
    ...b, at: answeredRef.current ? Date.now() - answeredRef.current : 0,
  }]));

  // Speak the line for this turn, then listen if the phase expects an answer.
  useEffect(() => {
    if (state.turn === 0) return undefined;
    const raw = promptFor(state);
    if (!raw?.text) return undefined;
    const ctrl = new AbortController();
    listenCtrl.current = ctrl;
    let cancelled = false;
    (async () => {
      // Tamil, Bengali, Urdu...: MEGHNAAD's own lines are translated by Sarvam (English if that fails).
      let p = raw;
      if (raw.translate || raw.tail) {
        const tr = (t) => postTranslate(t, raw.lang).catch(() => t);
        const text = raw.translate ? await tr(raw.text) : raw.text;
        const tail = raw.tail ? await tr(raw.tail) : '';
        if (cancelled) return;
        p = { ...raw, text: tail ? `${text} ${tail}` : text, say: tail ? `${text} ${tail}` : text };
      }
      addBubble({ id: `m-${state.turn}`, who: 'meghnaad', text: p.text, lang: p.lang });
      caption('MEGHNAAD', p.text);
      setSpeaking(true);
      const spoke = await speak(p.say, p.lang);
      if (spoke?.error) setVoiceNote(`MEGHNAAD's voice didn't play here (${spoke.error}). The question is on screen.`);
      if (cancelled || ctrl.signal.aborted) return; // answered by typing while MEGHNAAD spoke
      setSpeaking(false);
      if (!needsListen(state)) return;
      if (!state.voice || voiceProblemRef.current) return; // a typed chat waits for the next message
      // Let MEGHNAAD's voice die away in the room before the microphone opens.
      await new Promise((r) => setTimeout(r, 300));
      if (cancelled || ctrl.signal.aborted) return;
      setListening(true);
      setInterim('');
      try {
        const listenFn = demoRef.current?.listen ?? listen;
        const onInterim = (t) => { setInterim(t); caption(FARMER.name, t); };
        const text = await listenFn(state.lang, { onInterim, signal: ctrl.signal, prompt: p.text, ignore: [p.text, p.say] });
        if (cancelled) return;
        addBubble({ id: `f-${state.turn}`, who: 'farmer', text, lang: state.lang });
        dispatch({ type: 'HEARD', text });
      } catch (err) {
        if (cancelled || err.code === 'Aborted') return;
        if (err.code === 'Silence') {
          dispatch({ type: 'SILENCE' });
        } else {
          if (err.fatal) {
            // A technical failure, not the farmer: say why, stay on this question, and type instead.
            const why = friendlyError(err);
            voiceProblemRef.current = why;
            setVoiceProblem(why);
          } else {
            dispatch({ type: 'LISTEN_FAILED' });
          }
        }
      } finally {
        if (!cancelled) {
          setListening(false);
          setInterim('');
        }
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
      stopSpeaking();
      setSpeaking(false);
      setListening(false);
    };
    // Runs once per turn by design: `turn` changes whenever a new line must be spoken.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.turn]);

  // Exactly one POST per submit. The ref guard also stops StrictMode from posting twice.
  useEffect(() => {
    if (state.phase !== 'submitting' || sentSeq.current === state.submitSeq) return;
    sentSeq.current = state.submitSeq;
    postReport({ ...state.submit, date, place }, apiOpts())
      .then((res) => {
        onReport(res.report, { provisional: false });
        dispatch({ type: 'REPORT_RESULT', report: res.report, readBack: res.readBack, clarify: res.clarify });
      })
      .catch((err) => {
        onToast(friendlyError(err));
        dispatch({ type: 'REPORT_ERROR', message: friendlyError(err) });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.submitSeq, state.phase]);

  // Whatever the farmer said first is sorted by the server: rain report, question, damage, or something else.
  // A slow answer (forecast call, translation, LLM) never leaves the chat silent: a short line after 1.2 s, another
  // after 8 s, spoken in a voice chat; the answer interrupts it. The scripted demo keeps its own timing.
  useEffect(() => {
    if (state.phase !== 'routing' || askedSeq.current === state.askSeq) return;
    askedSeq.current = state.askSeq;
    const lang = state.lang;
    const say = (stage) => () => {
      const line = fillerFor(lang, stage);
      setWaiting(line);
      if (state.voice && !voiceProblemRef.current) speak(line, lang).catch(() => {});
    };
    clearFillers();
    if (!demoRef.current) fillerTimers.current = [setTimeout(say('first'), FIRST_MS), setTimeout(say('long'), LONG_MS)];
    postAsk({ ...state.ask, date, place }, apiOpts())
      .then((result) => {
        clearFillers();
        // "jila badalkar Jalandhar kar do": the farmer's place changes, as if picked in the location search.
        const np = result?.newPlace;
        if (np && Number.isFinite(np.lat)) onPlace?.({ name: np.village, village: np.village, lat: np.lat, lon: np.lon, district: np.district ?? null, state: np.state ?? null });
        dispatch({ type: 'ASK_RESULT', result });
      })
      .catch(() => { clearFillers(); dispatch({ type: 'ASK_ERROR' }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.askSeq, state.phase]);
  useEffect(() => () => fillerTimers.current.forEach(clearTimeout), []);

  // A sow / irrigate / spray / frost / harvest question: the Megh Sabha answers it for that crop.
  useEffect(() => {
    if (state.phase === 'deciding' && state.decision && decidedSeq.current !== state.decision.id) {
      decidedSeq.current = state.decision.id;
      onAsk?.(state.decision);
    }
  }, [state.phase, state.decision, onAsk]);

  useEffect(() => {
    if (state.phase === 'confirmed' && confirmedSeq.current !== state.submitSeq) {
      confirmedSeq.current = state.submitSeq;
      onConfirmed(state.report, state.pending);
    }
  }, [state.phase, state.submitSeq, state.report, onConfirmed]);

  useEffect(() => {
    logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [bubbles, interim]);


  const hangUp = () => dispatch({ type: 'HANG_UP' });

  // Run Demo: a new demo id starts golden path A from the top; clearing it hangs up.
  const hadDemo = useRef(false);
  useEffect(() => {
    if (!demo) {
      if (hadDemo.current) hangUp();
      hadDemo.current = false;
      return undefined;
    }
    hadDemo.current = true;
    dispatch({ type: 'SET_LANG', lang: 'hi-IN' });
    let cancelled = false;
    // Ramesh opens the chat by voice (the scripted listen speaks his line), as a farmer would.
    const t = setTimeout(async () => {
      setListening(true);
      const text = await demo.listen('hi-IN', { prompt: 'Baarish kitni der hui?', onInterim: (x) => { setInterim(x); caption(FARMER.name, x); } }).catch(() => null);
      setListening(false);
      setInterim('');
      if (!cancelled && text) startChat(text, true);
    }, DEMO.answerDelayMs);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo?.id]);

  const { phase } = state;
  const inCall = IN_CALL.has(phase);
  const finished = CAN_START.has(phase) && phase !== 'idle';
  const canStart = CAN_START.has(phase);
  const busy = phase === 'routing' || phase === 'submitting';

  const pressGreen = () => { if (phase === 'ringing') dispatch({ type: 'ANSWER_CALL' }); };
  const pressRed = () => { if (phase === 'ringing' || inCall) hangUp(); };
  const canType = needsListen(state);

  // The first message of a new chat, typed or spoken: no missed call and no fixed questions.
  const startChat = (text, voice) => {
    answeredRef.current = Date.now();
    setBubbles([{ id: `f-start-${answeredRef.current}`, who: 'farmer', text, lang: state.lang, at: 0 }]);
    onStart?.();
    dispatch({ type: 'START_CHAT', text, voice });
  };

  // A message in the chat: starts a new chat, or answers MEGHNAAD's question.
  const send = (text, voice) => {
    if (!text) return;
    if (canStart) { startChat(text, voice); return; }
    if (!canType) return;
    listenCtrl.current?.abort();
    addBubble({ id: `f-${state.turn}`, who: 'farmer', text, lang: state.lang });
    dispatch({ type: 'VOICE', on: voice });
    dispatch({ type: 'HEARD', text });
  };

  const submitTyped = (e) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || busy) return;
    setTyped('');
    send(text, false);
  };

  // The mic: hear one message now (and keep listening after MEGHNAAD's next lines). Tap again to stop.
  const micCtrl = useRef(null);
  const tapMic = async () => {
    if (listening) { listenCtrl.current?.abort(); micCtrl.current?.abort(); return; }
    if (busy || !(canStart || canType)) return;
    listenCtrl.current?.abort();
    stopSpeaking();
    const ctrl = new AbortController();
    micCtrl.current = ctrl;
    setListening(true);
    setInterim('');
    try {
      let spoke = null;
      const text = await listen(state.lang, { onInterim: setInterim, signal: ctrl.signal, detect: true, onLang: (code) => { spoke = code; } });
      // Spoken in another language the app speaks: the call switches to it. A clear sentence only ("ok" or "bye" is
      // said in every language), and Hindi that the detector calls Marathi stays Hindi.
      const offered = offeredLanguages(languages).map((l) => l.code);
      if (spoke && spoke !== state.lang && offered.includes(spoke) && shouldSwitch(text, spoke)) setLang(spoke);
      send(text, true);
    } catch (err) {
      if (err.code !== 'Aborted' && err.code !== 'Silence') {
        const why = friendlyError(err);
        if (err.fatal) { voiceProblemRef.current = why; setVoiceProblem(why); } else onToast?.(why);
      }
    } finally {
      setListening(false);
      setInterim('');
    }
  };

  // The call clock starts when MEGHNAAD's call is answered.
  useEffect(() => {
    if ((phase === 'open' || phase === 'routing' || phase === 'asking') && answeredAt == null) {
      answeredRef.current = Date.now();
      setAnsweredAt(answeredRef.current);
    }
    if (phase === 'idle' || phase === 'ringing') answeredRef.current = null;
    if (phase === 'idle' || phase === 'ringing') setAnsweredAt(null);
  }, [phase, answeredAt]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), inCall ? 1000 : 20000);
    return () => clearInterval(t);
  }, [inCall]);

  // Keyboard: 1/2/3 are the rain keys, Enter answers, Escape hangs up. App closes sheets first on Escape.
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return;
      const a = callKeyAction(e, { phase, rainKeysLive: false, inCall });
      if (!a) return;
      e.preventDefault();
      if (a.type === 'answer') pressGreen();
      if (a.type === 'hangup') pressRed();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => { onPhase?.(phase); }, [phase, onPhase]);
  useEffect(() => {
    onLang?.(state.lang);
    try { localStorage.setItem(LANG_KEY, state.lang); } catch { /* storage blocked */ }   // kept when changed by voice too
  }, [state.lang, onLang]);

  const setLang = (lang) => {
    dispatch({ type: 'SET_LANG', lang });
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* storage blocked */ }
  };

  const status =
    phase === 'submitting' || phase === 'routing' ? 'Understanding…'
      : speaking ? 'MEGHNAAD is speaking'
        : listening ? 'Listening. Speak now.'
          : '';

  const clockNow = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <div className={`ph phase-${phase}`}>
      <div className="ph-status" aria-hidden="true">
        <span>{clockNow}</span>
        <span className="ph-island" />
        <span className="ph-icons">
          <svg viewBox="0 0 18 12" width="18" height="12"><path d="M1 11h2V8H1zm4 0h2V6H5zm4 0h2V3H9zm4 0h2V1h-2z" fill="currentColor" /></svg>
          <svg viewBox="0 0 26 12" width="24" height="12"><rect x="0.5" y="0.5" width="22" height="11" rx="3" fill="none" stroke="currentColor" /><rect x="2" y="2" width="16" height="8" rx="1.5" fill="currentColor" /><rect x="23.5" y="4" width="2" height="4" rx="1" fill="currentColor" /></svg>
        </span>
      </div>

      {phase === 'ringing' ? (
        <div className="ph-incoming" aria-live="assertive">
          <p className="ph-inc-label">Incoming call</p>
          <div className="ph-avatar" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="52" height="52"><path d="M16 3c5.5 7.2 9 12.3 9 16.5a9 9 0 0 1-18 0C7 15.3 10.5 10.2 16 3Z" fill="currentColor" /></svg>
          </div>
          <p className="ph-inc-name">MEGHNAAD is calling</p>
          <p className="ph-inc-sub">About your {state.missedCalls} missed call{state.missedCalls > 1 ? 's' : ''}. Answer to report the rain.</p>
          <div className="ph-inc-actions">
            <span className="ph-round-wrap">
              <button type="button" className="ph-round is-decline" onClick={pressRed} aria-label="Hang up">
                <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M12 9c-1.6 0-3.15.25-4.6.72v3.1a1 1 0 0 1-.56.9 11.5 11.5 0 0 0-2.66 1.85 1 1 0 0 1-1.41 0L.29 13.08a1 1 0 0 1 0-1.41A16.9 16.9 0 0 1 12 7c4.4 0 8.4 1.7 11.71 4.67a1 1 0 0 1 0 1.41l-2.48 2.49a1 1 0 0 1-1.41 0 11.3 11.3 0 0 0-2.67-1.85 1 1 0 0 1-.56-.9v-3.1A15 15 0 0 0 12 9Z" /></svg>
              </button>
              Decline
            </span>
            <span className="ph-round-wrap">
              <button type="button" className="ph-round is-answer" onClick={pressGreen} aria-label="Answer">
                <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z" /></svg>
              </button>
              Answer
            </span>
          </div>
        </div>
      ) : (
        <>
          <header className="ph-head">
            <div>
              <p className="ph-title">{inCall ? 'MEGHNAAD' : `${FARMER.name}’s phone`}</p>
              {inCall ? (
                <p className={`ph-sub${listening ? ' is-listening' : ''}`}>
                  {status || 'On the call'}
                  {answeredAt != null && <span className="call-clock" aria-label="Call time">{formatClock(now - answeredAt)}</span>}
                </p>
              ) : <LocationPicker place={place} onPlace={onPlace} />}
            </div>
            <label className="lang-select">
              <span className="sr-only">Call language</span>
              <select value={state.lang} onChange={(e) => setLang(e.target.value)}>
                {offeredLanguages(languages).map((l) => <option key={l.code} value={l.code}>{l.label}{l.voice ? '' : ' (text)'}</option>)}
              </select>
            </label>
          </header>

          <div className="ph-body" ref={logRef} aria-live="polite">
            {phase === 'idle' && bubbles.length === 0 && (
              <div className="ph-idle">
                <p className="ph-big">Kya hua?</p>
                <p>Tell MEGHNAAD anything, in your own words: the rain that fell, a question about sowing or the weather, or damage in the field. Type below, or tap the mic and speak.</p>
              </div>
            )}
            {bubbles.length > 0 && (
              <ol className="ph-lines">
                {bubbles.map((b) => (
                  <li key={b.id} className={`ph-line is-${b.who}`}>
                    <span className="ph-line-meta">{b.who === 'meghnaad' ? 'MEGHNAAD' : FARMER.name}<time>{b.at != null ? formatClock(b.at) : ''}</time>{LANG_NAMES[b.lang] && <span className="ph-line-lang">{LANG_NAMES[b.lang]}</span>}</span>
                    <p lang={b.lang}>{b.text}</p>
                  </li>
                ))}
                {waiting && (
                  <li className="ph-line is-meghnaad is-waiting" aria-live="polite">
                    <span className="ph-line-meta">MEGHNAAD</span>
                    <p lang={state.lang}>{waiting}</p>
                  </li>
                )}
                {listening && interim && (
                  <li className="ph-line is-farmer is-interim">
                    <span className="ph-line-meta">{FARMER.name}<span className="ph-line-lang">Listening in {LANG_NAMES[state.lang] ?? state.lang}</span></span>
                    <p lang={state.lang}>{interim}</p>
                  </li>
                )}
              </ol>
            )}
            {finished && (
              <p className={`screen-result${phase === 'error' ? ' is-error' : ''}`}>
                {phase === 'confirmed' && 'Report confirmed. Write or speak again any time.'}
                {phase === 'ended' && 'Chat ended. Write or speak again any time.'}
                {phase === 'deciding' && 'The Megh Sabha is answering.'}
                {phase === 'bye' && 'Chat ended. Write or speak again any time.'}
                {phase === 'error' && state.error}
              </p>
            )}
          </div>

          {phase !== 'ringing' && (voiceProblem || voiceNote) && (
            <div className="ph-voice-problem" role="alert">
              {voiceProblem && <p>{voiceProblem}</p>}
              {!voiceProblem && voiceNote && <p>{voiceNote}</p>}
              {voiceProblem && (
                <button type="button" onClick={() => { voiceProblemRef.current = null; setVoiceProblem(null); dispatch({ type: 'VOICE', on: true }); dispatch({ type: 'REASK' }); }}>
                  Try the microphone again
                </button>
              )}
            </div>
          )}
          {listening && <span className="listen-cap" style={{ animationDuration: `${LISTEN_CAP_MS}ms` }} aria-hidden="true" />}
          <form className="type-answer chat-box" onSubmit={submitTyped}>
            <label className="sr-only" htmlFor="typed-answer">Your message</label>
            <input
              id="typed-answer"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={canStart ? 'Kuch bhi likhiye: baarish, sawaal, nuksaan' : 'Jawab likhiye'}
              lang={state.lang}
              autoComplete="off"
            />
            <button
              type="button"
              className={`chat-mic${listening ? ' is-listening' : ''}`}
              onClick={tapMic}
              disabled={busy || !(canStart || canType || listening)}
              aria-label={listening ? 'Stop listening' : 'Speak'}
              aria-pressed={listening}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z" /></svg>
            </button>
            <button type="submit" disabled={!typed.trim() || busy || !(canStart || canType)}>Send</button>
          </form>

          {inCall && (
            <div className="ph-callbar">
              <button type="button" className="ph-round is-decline" onClick={pressRed} aria-label="Hang up">
                <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M12 9c-1.6 0-3.15.25-4.6.72v3.1a1 1 0 0 1-.56.9 11.5 11.5 0 0 0-2.66 1.85 1 1 0 0 1-1.41 0L.29 13.08a1 1 0 0 1 0-1.41A16.9 16.9 0 0 1 12 7c4.4 0 8.4 1.7 11.71 4.67a1 1 0 0 1 0 1.41l-2.48 2.49a1 1 0 0 1-1.41 0 11.3 11.3 0 0 0-2.67-1.85 1 1 0 0 1-.56-.9v-3.1A15 15 0 0 0 12 9Z" /></svg>
              </button>
            </div>
          )}
        </>
      )}
      <span className="ph-home" aria-hidden="true" />
    </div>
  );
}
