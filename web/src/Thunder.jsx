import { useEffect, useRef, useState } from 'react';
import { thunderKm, isDanger, isLightningWord, isThunderWord, warningLine } from './thunder.js';
import { speak, listen, hasRecognition } from './voice.js';

/**
 * Thunder counter. Tap at the flash and again at the thunder, or say "bijli" then "garja".
 * Distance = seconds × 0.343 km. Under 8 km MEGHNAAD speaks a Hindi warning and the screen flashes red.
 */
/** heading: 'h2' in the console's sheet, 'h3' under a page section's own h2. */
export default function Thunder({ heading: Heading = 'h2' }) {
  const [phase, setPhase] = useState('idle'); // idle | counting | result
  const [seconds, setSeconds] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [heard, setHeard] = useState('');
  const [flash, setFlash] = useState(0);
  const startedAt = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const start = () => {
    startedAt.current = performance.now();
    setSeconds(0);
    setPhase('counting');
  };
  const stop = () => {
    const s = (performance.now() - startedAt.current) / 1000;
    setSeconds(s);
    setPhase('result');
    const km = thunderKm(s);
    if (isDanger(km)) {
      setFlash((n) => n + 1);
      const w = warningLine(km);
      speak(w.say, w.lang);
    }
  };
  const press = () => {
    if (phaseRef.current === 'counting') stop();
    else start();
  };

  // Live seconds while counting.
  useEffect(() => {
    if (phase !== 'counting') return undefined;
    const t = setInterval(() => setSeconds((performance.now() - startedAt.current) / 1000), 100);
    return () => clearInterval(t);
  }, [phase]);

  // Voice mode: listen in a loop for "bijli" (start) and "garja" (stop).
  useEffect(() => {
    if (!voiceOn) return undefined;
    const ctrl = new AbortController();
    (async () => {
      while (!ctrl.signal.aborted) {
        try {
          const text = await listen('hi-IN', { signal: ctrl.signal, onInterim: setHeard });
          setHeard(text);
          if (phaseRef.current !== 'counting' && isLightningWord(text)) start();
          else if (phaseRef.current === 'counting' && isThunderWord(text)) {
            stop();
            setVoiceOn(false);
            return;
          }
        } catch (err) {
          if (err.code === 'Aborted' || err.fatal) { setVoiceOn(false); return; }
          // Silence or a missed word: keep listening.
        }
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceOn]);

  const km = thunderKm(seconds);
  const danger = phase === 'result' && isDanger(km);

  return (
    <section className="thunder" aria-labelledby="thunder-title">
      <Heading id="thunder-title" className="panel-title">Thunder distance</Heading>
      <p className="panel-sub">Tap at the flash, tap again at the thunder. Or say “bijli”, then “garja”.</p>

      <div className="thunder-row">
        <button type="button" className={`thunder-btn ${phase === 'counting' ? 'is-counting' : ''}`} onClick={press}>
          {phase === 'counting' ? 'Thunder heard' : 'Flash seen'}
        </button>
        <output className={`thunder-readout ${danger ? 'is-danger' : ''}`} aria-live="polite">
          {/* the box says what it will hold before the first tap: a bare dash read as a broken value */}
          <span className="thunder-label">{phase === 'counting' ? 'Since the flash' : 'How far'}</span>
          {phase === 'idle' && <span className="thunder-num is-idle">— km</span>}
          {phase === 'counting' && <span className="thunder-num">{seconds.toFixed(1)} s</span>}
          {phase === 'result' && (
            <>
              <span className="thunder-num">{km.toFixed(1)} km</span>
              <span className="thunder-note">{danger ? 'Turant khet se niklo!' : 'Outside 8 km'}</span>
            </>
          )}
        </output>
      </div>

      {hasRecognition() && (
        <button type="button" className="btn-quiet thunder-voice" aria-pressed={voiceOn} onClick={() => setVoiceOn((v) => !v)}>
          {voiceOn ? 'Stop listening' : 'Count by voice'}
        </button>
      )}
      {voiceOn && heard && <p className="thunder-heard" lang="hi">Heard: {heard}</p>}

      {flash > 0 && <div key={flash} className="danger-flash" aria-hidden="true" />}
    </section>
  );
}
