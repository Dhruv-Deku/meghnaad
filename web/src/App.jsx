import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { consoleKeyAction, isTypingTarget, SHORTCUTS } from './shortcuts.js';
import { STAGES, consoleStage } from './stages.js';
import ReportCard from './ReportCard.jsx';
import { getConfig, getReports, isUsingMock, subscribeMock, isMockOff, subscribeEvents, postReport } from './api.js';
import { DEFAULT_LAYER } from './mapLayers.js';
import VillageSearch, { VillageCard } from './VillageSearch.jsx';
import DistrictCard from './DistrictCard.jsx';
import { setVoiceConfig, hasRecognition, speak, stopSpeaking, voiceFor } from './voice.js';
import { friendlyError } from './errors.js';
import { onNotify } from './notify.js';
import { FARMER } from './farmer.js';
import { ScenarioContext, GOLDEN_PATH_ID, pickScenario } from './scenario.js';
import CallScreen from './CallScreen.jsx';
const RainMap = lazy(() => import('./RainMap.jsx'));
import MeghSabha from './MeghSabha.jsx';
import { DEMO, createScriptedListen } from './demoScript.js';
import TimeMachine from './TimeMachine.jsx';
const DataDesk = lazy(() => import('./DataDesk.jsx'));
import Thunder from './Thunder.jsx';
import { Port3D, PhoneCanvas, useWebGL } from './pages/shared.jsx';
import Home from './pages/Home.jsx';
import How from './pages/How.jsx';
import Evidence from './pages/Evidence.jsx';
import Proof from './pages/Proof.jsx';
import { ROUTES, useRoute, navigate } from './router.js';
import { gsap, ScrollTrigger, useSmoothScroll, scrollToTop, reducedMotion } from './motion/motion.js';
import { useTheme } from './theme.js';
import StageBar from './StageBar.jsx';
import { stageWanted } from './stage.js';
import { SeedBag, VotePanel, RainingNow, GaugeReading } from './StageOverlays.jsx';
import { getRealReports, revealVote, closeVote } from './stageApi.js';

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

function Status({ config, usingMock, hindiVoice }) {
  const online = useOnline();
  const key = (on, name, why, detail) => (
    <span className={`stat ${on ? 'is-on' : ''}`} title={why}>
      <i aria-hidden="true" />{name} {config ? (on ? `on${detail ? `, ${detail}` : ''}` : 'key not set') : '…'}
    </span>
  );
  const quota = config?.sarvamQuota;
  return (
    <div className="status" aria-label="Status">
      {usingMock && (
        <span className="mock-tag" title="The server didn't answer, so the app is using bundled demo data. Add ?mock=off to the URL to see the real error.">
          MOCK data
        </span>
      )}
      {!online && <span className="stat is-warn" title="No network. The console runs on data cached in the app."><i aria-hidden="true" />Offline, using cached data</span>}
      {isMockOff() && <span className="stat">Mock fallback off</span>}
      {key(config?.sarvam, 'Sarvam voice', "Optional upgrade. Without a key, the browser's own voice is used.",
        quota?.left != null ? `${quota.left} of ${quota.limit} calls left today` : '')}
      {key(config?.llm, 'LLM wording', 'Optional upgrade. Without a key, template sentences are used.', config?.llmModel ?? '')}
      {config && !config.sarvam && hindiVoice === null && (
        <span className="stat is-warn" title="Windows: Settings, Time & language, Speech, Add voices, Hindi. Then restart Chrome.">
          <i aria-hidden="true" />No Hindi voice installed
        </span>
      )}
      {hindiVoice && <span className="stat is-on" title={hindiVoice.name}><i aria-hidden="true" />Hindi voice ready</span>}
      {!hasRecognition() && <span className="stat is-warn"><i aria-hidden="true" />Voice input needs Chrome</span>}
    </div>
  );
}

function Caption({ line }) {
  if (!line?.text) return null;
  return (
    <div className="caption" role="status" aria-live="polite">
      <span className="caption-who">{line.who}</span>
      <span className="caption-text">{line.text}</span>
    </div>
  );
}

// The console's tools: each opens a sheet over the bottom of the map; pressing it again closes it.
const DOCK = [
  { id: 'data', label: 'Data' },
  {
    id: 'tm', label: 'Time Machine',
    icon: <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  },
  {
    id: 'thunder', label: 'Thunder',
    icon: <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>,
  },
];

// The map has its own column; a little room keeps a flyTo clear of the legend and the report strip.
const MAP_PADDING = { left: 40, right: 40, top: 96, bottom: 80 };

/** A boolean kept in localStorage, so the console remembers what you chose to hide. */
function usePersistentFlag(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v == null ? initial : v === '1';
    } catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* storage blocked */ }
  }, [key, value]);
  return [value, setValue];
}

function useWide() {
  const query = '(min-width: 1101px) and (min-height: 640px)';
  const [wide, setWide] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const TITLES = {
  '/': 'MEGHNAAD: satellites see clouds, MEGHNAAD hears the rain',
  '/how': 'How MEGHNAAD decides',
  '/evidence': 'The evidence behind MEGHNAAD',
  '/proof': 'Proof: facts, accuracy, folk sayings and lightning',
  '/console': 'Live console, MEGHNAAD',
};

function ShortcutCard({ onClose, children }) {
  return (
    <div className="shortcut-card" role="dialog" aria-label="Help and status">
      {children && (
        <div className="help-status">
          <h2>Status</h2>
          {children}
        </div>
      )}
      <div className="shortcut-head">
        <h2>Keyboard shortcuts</h2>
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Close shortcuts">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </div>
      <dl>
        {SHORTCUTS.map(([k, what]) => (
          <div key={k}><dt>{k.split(', ').map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{what}</dd></div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The call UI lives in one stable element, rendered once by a portal, so it never remounts (and never loses a
 * call in progress) while the 3D phone loads or the layout changes. A slot just adopts that element.
 */
function HostSlot({ host }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.appendChild(host);
    return () => { if (host.parentNode === el) el.removeChild(host); };
  }, [host]);
  return <div ref={ref} className="ph-slot" />;
}

function Toasts({ toasts, onDismiss }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span className="toast-text">{t.text}</span>
          {t.retry && (
            <button type="button" className="toast-retry" onClick={() => { onDismiss(t.id); t.retry(); }}>Try again</button>
          )}
          <button type="button" className="toast-close" onClick={() => onDismiss(t.id)} aria-label="Dismiss">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </button>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [config, setConfig] = useState(null);
  // The scenario (a replayed day or live today) is remembered; its date goes on every call.
  const [scenarioId, setScenarioIdState] = useState(() => {
    try { return localStorage.getItem('meghnaad-scenario'); } catch { return null; }
  });
  const scenario = pickScenario(config?.scenarios, scenarioId);
  const [mapLayer, setMapLayerState] = useState(() => {
    try { return localStorage.getItem('meghnaad-map-layer') ?? DEFAULT_LAYER; } catch { return DEFAULT_LAYER; }
  });
  const setMapLayer = (id) => {
    setMapLayerState(id);
    try { localStorage.setItem('meghnaad-map-layer', id); } catch { /* storage blocked */ }
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const [village, setVillage] = useState(null);
  const [mapFocus, setMapFocus] = useState(null);
  const [district, setDistrict] = useState(null);
  // The District Report Card opens from a map click or a district search; a search also flies the map there.
  const openDistrict = (name, cell) => {
    setDistrict(name);
    setTab('district');
    if (cell) setMapFocus({ lat: cell[0], lon: cell[1], zoom: 7, key: Date.now() });
  };
  const [usingMock, setUsingMock] = useState(isUsingMock());
  const [current, setCurrent] = useState(null); // { report, provisional }
  const [confirmed, setConfirmed] = useState(null);
  // A question the farmer asked on the call ("gehun mein sinchai karun?"): the Sabha answers for that crop.
  const [asked, setAsked] = useState(null);
  const [callLang, setCallLang] = useState(null);
  // The farmer's location, chosen on the phone (search or GPS); null is the demo farmer's village.
  const [place, setPlaceState] = useState(() => { try { return JSON.parse(localStorage.getItem('meghnaad-place')) ?? null; } catch { return null; } });
  const setPlace = useCallback((p) => {
    setPlaceState(p);
    try { if (p) localStorage.setItem('meghnaad-place', JSON.stringify(p)); else localStorage.removeItem('meghnaad-place'); } catch { /* storage blocked */ }
  }, []);   // the chat's language: the Megh Sabha answers in it too   // { crop, question } or null for the scenario's own
  const [reports, setReports] = useState([]);
  const [reportsTry, setReportsTry] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [theme, toggleTheme] = useTheme();
  const webgl = useWebGL();
  const [demo, setDemo] = useState(null); // { id, listen } while Run Demo plays
  const [caption, setCaption] = useState(null);
  const [tab, setTab] = useState('map');
  const [map3d, setMap3d] = useState(false);
  const [hindiVoice, setHindiVoice] = useState(undefined); // undefined = still checking
  const [tmJump, setTmJump] = useState(0);
  // Stage mode (?stage): the presenter speaks commands through Wispr Flow. Overlays are the finale's moments.
  const [stageMode] = useState(() => stageWanted());
  const [overlay, setOverlay] = useState(null);     // { kind: 'seed' | 'vote' | 'rain', fresh?, key }
  const [realMode, setRealMode] = useState(null);   // null | 'loading' | { count, villages }
  const placesRef = useRef([]);
  const [debateToken, setDebateToken] = useState(0);   // "let the Sabha argue": replay the council aloud
  const realModeRef = useRef(null);
  realModeRef.current = realMode;
  const [adviceDone, setAdviceDone] = useState(false);
  const toastId = useRef(0);
  const demoRef = useRef(null);
  demoRef.current = demo;
  const route = useRoute();
  const [shown, setShown] = useState(route);
  const curtain = useRef(null);
  useSmoothScroll(shown !== '/console');

  useEffect(() => subscribeMock(setUsingMock), []);

  useEffect(() => {
    let alive = true;
    getConfig().then((cfg) => {
      if (!alive) return;
      setConfig(cfg);
      setVoiceConfig(cfg);
    });
    return () => { alive = false; };
  }, []);

  const toast = useCallback((text, retry) => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts.filter((t) => t.text !== text).slice(-2), { id, text, retry }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), retry ? 10000 : 6000);
  }, []);
  useEffect(() => onNotify(({ text, retry }) => toast(text, retry)), [toast]);

  useEffect(() => {
    let alive = true;
    voiceFor('hi-IN').then((v) => { if (alive) setHindiVoice(v); });
    return () => { alive = false; };
  }, []);

  // Other farmers' reports, loaded once (the current call's report is drawn separately, so no duplicates).
  useEffect(() => {
    let alive = true;
    getReports({ date: scenario.date })
      .then((rs) => { if (alive) setReports(Array.isArray(rs) ? rs : []); })
      .catch((err) => { if (alive) toast(friendlyError(err), () => setReportsTry((n) => n + 1)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.date, reportsTry]);

  // Real reports from the field and the hall, last 7 days, in place of the scenario's reports.
  useEffect(() => {
    if (realMode !== 'loading') return undefined;
    let alive = true;
    getRealReports(7)
      .then((d) => { if (!alive) return; setReports(d.reports); setRealMode({ count: d.count, villages: d.villages }); })
      .catch((err) => { if (alive) { toast(`Real reports: ${err.message}`); setRealMode(null); } });
    return () => { alive = false; };
  }, [realMode, toast]);

  // Live: every screen hears new reports (GET /api/events). Only this scenario's day is drawn, and never
  // the report this phone just made (it is already the falling marker).
  useEffect(() => subscribeEvents((r) => {
    // Showing real reports: a new one from a phone reloads the list, so the count stays true.
    if (r?.source && realModeRef.current && realModeRef.current !== 'loading') { setRealMode('loading'); return; }
    if (!r || r.lat == null || (r.date && r.date !== scenario.date)) return;
    if (currentRef.current?.report?.id === r.id) return;
    setReports((rs) => (rs.some((x) => x.id === r.id) ? rs : [...rs, r]));
  }), [scenario.date]);

  // One marker per call: the full report replaces the provisional missed-call drop.
  const sessionCount = useRef(0);
  const currentRef = useRef(null);
  const onReport = useCallback((report, { provisional }) => {
    if (!report) return;
    const prev = currentRef.current;
    // A new missed call: keep the last confirmed report on the map as an ordinary drop.
    if (provisional && prev && !prev.provisional && prev.report?.lat != null) {
      const r = prev.report;
      sessionCount.current += 1;
      const id = `session-${sessionCount.current}`;
      setReports((rs) => (rs.some((x) => x.id === id) ? rs : [...rs, {
        id, lat: r.lat, lon: r.lon, village: r.village, rainMm: r.rainMm, ts: new Date().toISOString(), trust: 1, simulated: false,
      }]));
    }
    currentRef.current = { report, provisional };
    setCurrent(currentRef.current);
    if (provisional) {
      setConfirmed(null);
      setAsked(null);
      setAdviceDone(false);
    }
  }, []);

  // A rain report may carry the question asked with it ("baarish hui, ab moongfali boun?").
  const onConfirmed = useCallback((report, pending) => {
    setAsked(pending ? { crop: pending.crop ?? null, question: pending.question ?? null } : null);
    setConfirmed(report);
  }, []);
  // A new chat on the phone: the last answer belongs to the last conversation.
  // Choosing your own place means today's data: replays are the demo farmer's Amreli records.
  useEffect(() => {
    if (!place || scenario.mode !== 'replay') return;
    const live = (config?.scenarios ?? []).find((s) => s.mode === 'live');
    if (live) chooseScenario(live.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);
  const onChatStart = useCallback(() => {
    setConfirmed(null);
    setAsked(null);
    setAdviceDone(false);
  }, []);
  const onAsk = useCallback((d) => {
    setAsked({ crop: d.crop, question: d.question });
    setAdviceDone(false);
    setConfirmed({ id: `ask-${d.id}-${Date.now()}`, question: d.text });
  }, []);

  // A new scenario starts a fresh call: the old report belongs to another day.
  const chooseScenario = (id) => {
    if (id === scenario.id) return;
    stopSpeaking();
    currentRef.current = null;
    setCurrent(null);
    setConfirmed(null);
    setAdviceDone(false);
    setAsked(null);
    setScenarioIdState(id);
    try { localStorage.setItem('meghnaad-scenario', id); } catch { /* storage blocked */ }
  };

  // Run Demo: golden path A with no mic and no keys. Every API call falls back to the bundled mocks.
  const runDemo = () => {
    stopSpeaking();
    currentRef.current = null;
    setCurrent(null);
    setConfirmed(null);
    setCaption(null);
    setTab('map');
    setDemo({ id: Date.now(), listen: createScriptedListen(DEMO.farmer, { speakFn: speak }) });
  };
  const stopDemo = () => {
    stopSpeaking();
    setDemo(null);
    setCaption(null);
  };
  const onCaption = useCallback((line) => setCaption(line), []);
  const onSabhaSpeech = useCallback((sp) => { if (demoRef.current) setCaption({ who: 'MEGHNAAD', text: sp.text }); }, []);

  // After the Referee's advice, the demo closes on the Time Machine line, then ends by itself.
  const onSabhaFinished = useCallback(async () => {
    setAdviceDone(true);
    const run = demoRef.current;
    if (!run) return;
    if (run.kind === 'jeera') {
      setTimeout(() => { if (demoRef.current === run) { setDemo(null); setCaption(null); } }, 2500);
      return;
    }
    setTab('tm');
    setTmJump((n) => n + 1);
    setCaption({ who: 'Time Machine', text: DEMO.timeMachine.text });
    await speak(DEMO.timeMachine.text, DEMO.timeMachine.lang);
    if (demoRef.current !== run) return;
    setTimeout(() => {
      if (demoRef.current !== run) return;
      setDemo(null);
      setCaption(null);
    }, 2500);
  }, []);



  // Page changes: a curtain covers the old page, the new one mounts underneath, the curtain lifts.
  useEffect(() => {
    if (route === shown) return undefined;
    const el = curtain.current;
    const swap = () => {
      setShown(route);
      scrollToTop();
      requestAnimationFrame(() => document.getElementById('main')?.focus({ preventScroll: true }));
    };
    if (reducedMotion() || !el) {
      swap();
      return undefined;
    }
    const tl = gsap.timeline();
    tl.set(el, { yPercent: 100, visibility: 'visible' })
      .to(el, { yPercent: 0, duration: 0.5, ease: 'power3.inOut' })
      .add(swap)
      .to(el, { yPercent: -100, duration: 0.65, ease: 'power3.inOut', delay: 0.15 })
      .set(el, { visibility: 'hidden' });
    return () => tl.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  useEffect(() => {
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [shown]);

  const dark = theme === 'dark';
  const wide = useWide();
  const [helpOpen, setHelpOpen] = useState(false);
  const [showPhone, setShowPhone] = usePersistentFlag('meghnaad-show-phone', true);
  const [showSabha, setShowSabha] = usePersistentFlag('meghnaad-show-sabha', true);

  // Golden path B: "Kal jeera boun?" on the live scenario. No call: Ramesh asks, the Sabha answers.
  const startJeeraDemo = () => {
    setShowPhone(true);
    setShowSabha(true);
    navigate('/console');
    const live = (config?.scenarios ?? []).find((s) => s.mode === 'live');
    if (live) chooseScenario(live.id);
    stopSpeaking();
    currentRef.current = null;
    setCurrent(null);
    setConfirmed(null);
    setAdviceDone(false);
    setTab('map');
    const run = { id: Date.now(), kind: 'jeera' };
    setDemo(run);
    setCaption({ who: FARMER.name, text: DEMO.jeera.text });
    speak(DEMO.jeera.say, 'hi-IN', { pitch: 0.8 }).then(() => {
      if (demoRef.current === run) setConfirmed({ id: `ask-${run.id}`, question: DEMO.jeera.text });
    });
  };

  const startDemo = () => {
    chooseScenario(GOLDEN_PATH_ID); // the demo is golden path A, 25 June 2015
    setShowPhone(true);
    setShowSabha(true);
    navigate('/console');
    runDemo();
  };
  // Raining now -> "pick number one": ask the Megh Sabha, live, for that district.
  const pickPlace = (p, crop) => {
    setOverlay(null);
    navigate('/console');
    const live = (config?.scenarios ?? []).find((s) => s.mode === 'live');
    if (live) chooseScenario(live.id);
    setPlace({ name: p.place ?? p.district, lat: p.lat, lon: p.lon, district: p.district, state: p.state });
    setShowSabha(true);
    setTab('map');
    setMapFocus({ lat: p.lat, lon: p.lon, zoom: 9, key: Date.now() });
    const c = crop ?? 'groundnut';
    setAsked({ crop: c, question: 'sow' });
    setAdviceDone(false);
    setConfirmed({ id: `stage-${Date.now()}`, question: `${c}: sow now?` });
  };

  // The bottle gauge on the table: the spoken reading goes in as today's rain report, the bottle fills on screen,
  // then the drop lands on the map and the Megh Sabha decides on it.
  const readGauge = async (text) => {
    navigate('/console');
    const live = (config?.scenarios ?? []).find((s) => s.mode === 'live');
    if (live) chooseScenario(live.id);
    setTab('map');
    const lang = /[ऀ-૿]/.test(text) || /\b(mein|paani|tak|nishaan|nishan|botal)\b/i.test(text) ? 'hi-IN' : 'en-IN';
    try {
      const res = await postReport({ farmerId: FARMER.id, text, lang, place: place ?? undefined }, { allowMock: false });
      setOverlay({ kind: 'gauge', key: Date.now(), report: res.report, readBack: res.readBack });
    } catch (err) {
      setOverlay({ kind: 'gauge', key: Date.now(), report: null, error: friendlyError(err) });
    }
  };
  const gaugeDone = (report) => {
    setOverlay(null);
    if (!report || report.rainMm == null) return;
    onReport(report, { provisional: false });
    setShowSabha(true);
    setTimeout(() => { setAsked(null); setAdviceDone(false); setConfirmed(report); }, 2200);
  };

  const onStage = (a) => {
    const key = Date.now();
    switch (a.type) {
      case 'route': setOverlay(null); navigate(a.path); break;
      case 'tab': setOverlay(null); navigate('/console'); setTab(a.tab); break;
      case 'close': setOverlay(null); setTab('map'); break;
      case 'phone': setShowPhone(a.on); break;
      case 'sabha': setShowSabha(a.on); break;
      case 'theme': if (a.dark !== dark) toggleTheme(); break;
      case 'startDemo': setOverlay(null); startDemo(); break;
      case 'stopDemo': stopDemo(); break;
      case 'seed': setOverlay({ kind: 'seed', key }); break;
      case 'debate': setOverlay(null); setShowSabha(true); setDebateToken((n) => n + 1); break;
      case 'gauge': readGauge(a.text); break;
      case 'voteOpen': setOverlay({ kind: 'vote', fresh: true, key }); break;
      case 'voteReveal':
        revealVote().catch((err) => toast(`Vote: ${err.message}`));
        setOverlay((o) => (o?.kind === 'vote' ? o : { kind: 'vote', key }));
        break;
      case 'voteClose': closeVote().catch(() => {}); setOverlay(null); break;
      case 'rainingNow': setOverlay({ kind: 'rain', key }); break;
      case 'pick': {
        const p = placesRef.current?.[a.n - 1];
        if (p) pickPlace(p, a.crop);
        else toast(`No place number ${a.n} is on screen`);
        break;
      }
      case 'realReports':
        setOverlay(null);
        if (a.on) { navigate('/console'); setTab('map'); setRealMode('loading'); } else { setRealMode(null); setReportsTry((n) => n + 1); }
        break;
      default: break;
    }
  };

  const [phoneHost] = useState(() => document.createElement('div'));
  const [callPhase, setCallPhase] = useState('idle');
  const stage = consoleStage(callPhase, { confirmed: Boolean(confirmed), adviceDone });


  const headerRef = useRef(null);
  const progressRef = useRef(null);

  useEffect(() => { document.title = TITLES[shown] ?? TITLES['/']; }, [shown]);

  // Console tools from the keyboard. Capture phase, so Escape closes a sheet before it reaches the phone.
  useEffect(() => {
    if (shown !== '/console') return undefined;
    const onKey = (e) => {
      if (isTypingTarget(e.target)) return;
      const a = consoleKeyAction(e, { tab, helpOpen });
      if (!a) return;
      e.preventDefault();
      if (a === 'close-help') setHelpOpen(false);
      else if (a === 'close-sheet') setTab('map');
      else if (a === 'help') setHelpOpen((o) => !o);
      else if (a === 'toggle-phone') setShowPhone((v) => !v);
      else if (a === 'toggle-sabha') setShowSabha((v) => !v);
      else setTab((t) => (t === a ? 'map' : a));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, tab, helpOpen]);
  useEffect(() => { if (shown !== '/console') setHelpOpen(false); }, [shown]);

  // Story pages: a reading-progress line under the header, and a header that steps aside while you read down.
  useEffect(() => {
    const header = headerRef.current;
    const bar = progressRef.current;
    header?.classList.remove('is-hidden');
    if (shown === '/console') {
      if (bar) bar.style.transform = 'scaleX(0)';
      return undefined;
    }
    let last = window.scrollY;
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      if (header) {
        if (y > 160 && y > last + 6) header.classList.add('is-hidden');
        else if (y < last - 6 || y <= 160) header.classList.remove('is-hidden');
      }
      last = y;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [shown]);

  // The theme changes in a circle that grows from the toggle.
  const onThemeClick = (e) => {
    if (!document.startViewTransition || reducedMotion()) {
      toggleTheme();
      return;
    }
    const x = e.clientX || window.innerWidth - 60;
    const y = e.clientY || 32;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const t = document.startViewTransition(() => flushSync(() => toggleTheme()));
    t.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 600, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  };

  return (
    <ScenarioContext.Provider value={{ scenario, scenarios: config?.scenarios ?? [scenario], setScenarioId: chooseScenario }}>
    <div className={`app route-${shown === '/' ? 'home' : shown.slice(1)}`}>
      <a
        className="skip-link"
        href="#/"
        onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
      >
        Skip to content
      </a>
      <header className="topbar" ref={headerRef}>
        <span className="read-progress" ref={progressRef} aria-hidden="true" />
        <a className="brand" href="#/" aria-label="MEGHNAAD, story page">
          <span className="wordmark">MEGHNAAD</span>
          <span className="wordmark-hi" lang="hi">मेघनाद</span>
        </a>
        <nav className="nav" aria-label="Pages">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#${r.path}`} aria-current={route === r.path ? 'page' : undefined}>{r.label}</a>
          ))}
        </nav>
        <div className="topbar-right">
          {shown === '/console' && (
            <label className="scenario-pick" title={scenario.label}>
              <span className="sr-only">Scenario</span>
              <select value={scenario.id} onChange={(e) => chooseScenario(e.target.value)} disabled={Boolean(demo)}>
                {(config?.scenarios?.length ? config.scenarios : [scenario]).map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={onThemeClick}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={dark ? 'Light theme' : 'Dark theme'}
          >
            {dark ? (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></g></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" fill="currentColor" /></svg>
            )}
          </button>
          {demo ? (
            <span className="demo-controls">
              <span className="demo-tag">Demo mode</span>
              <button type="button" className="btn-quiet" onClick={stopDemo}>Stop demo</button>
            </span>
          ) : (
            <button type="button" className="btn-demo" onClick={startDemo}>Watch the demo</button>
          )}
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        {shown === '/' && <Home dark={dark} webgl={webgl} onDemo={startDemo} />}
        {shown === '/how' && <How dark={dark} webgl={webgl} onDemo={startDemo} />}
        {shown === '/evidence' && <Evidence onDemo={startDemo} />}
        {shown === '/proof' && <Proof />}
        {shown === '/console' && (
          <section className={`desk${showPhone ? '' : ' phone-off'}${showSabha ? '' : ' sabha-off'}`} aria-labelledby="app-title">
            <h1 id="app-title" className="sr-only">Live console</h1>

            <div className="desk-bar" role="toolbar" aria-label="Console tools">
              <ol className="pipeline" aria-label="Where the call is">
                {STAGES.map((label, i) => (
                  <li key={label} className={i < stage ? 'is-done' : i === stage ? 'is-now' : ''} aria-current={i === stage ? 'step' : undefined}>
                    <span className="pipeline-n">{i + 1}</span> <span className="pipeline-name">{label}</span>
                  </li>
                ))}
              </ol>
              {usingMock && <span className="mock-tag" title="The server didn't answer, so the console is using bundled demo data.">Mock data</span>}
              {realMode && (
                <span className="real-tag" role="status">
                  {realMode === 'loading' ? 'Loading real reports…' : `Real reports, last 7 days: ${realMode.count} from ${realMode.villages} ${realMode.villages === 1 ? 'village' : 'villages'}`}
                </span>
              )}
              <div className="desk-tools">
                <button type="button" className={`tool-btn${!showPhone && callPhase === 'ringing' ? ' is-alert' : ''}`} aria-pressed={showPhone} onClick={() => setShowPhone((v) => !v)} title={showPhone ? 'Hide the phone (P)' : 'Show the phone (P)'}>
                  {!showPhone && callPhase === 'ringing' ? 'Phone ringing' : 'Phone'}
                </button>
                <button type="button" className={`tool-btn${!showSabha && adviceDone ? ' is-alert' : ''}`} aria-pressed={showSabha} onClick={() => setShowSabha((v) => !v)} title={showSabha ? 'Hide the Megh Sabha (M)' : 'Show the Megh Sabha (M)'}>
                  {!showSabha && adviceDone ? 'Verdict ready' : 'Megh Sabha'}
                </button>
                <span className="tool-sep" role="separator" />
                <button type="button" className="tool-btn" aria-expanded={searchOpen} onClick={() => setSearchOpen((o) => !o)}>Find a village</button>
                {DOCK.map((d) => (
                  <button key={d.id} type="button" className="tool-btn" aria-pressed={tab === d.id} onClick={() => setTab(tab === d.id ? 'map' : d.id)} title={`${d.label} (${({ tm: 'T', thunder: 'H', data: 'D' })[d.id]})`}>
                    {d.label}
                  </button>
                ))}
                <button type="button" className="tool-btn tool-help" aria-expanded={helpOpen} onClick={() => setHelpOpen((o) => !o)} title="Help and status (?)" aria-label="Help and status">
                  <kbd>?</kbd>
                </button>
              </div>
            </div>

            {createPortal(
              <CallScreen key={scenario.id} date={scenario.date} languages={config?.languages} place={place} onPlace={setPlace} onLang={setCallLang} onReport={onReport} onConfirmed={onConfirmed} onAsk={onAsk} onStart={onChatStart} onToast={toast} onCaption={onCaption} onPhase={setCallPhase} demo={demo?.kind === 'jeera' ? null : demo} />,
              phoneHost,
            )}
            {(() => {
              const call = <HostSlot host={phoneHost} />;
              return wide && webgl ? (
                <div className="desk-phone" aria-label="Phone call" aria-hidden={!showPhone}>
                  <Suspense fallback={<div className="ph-frame">{call}</div>}>
                    <PhoneCanvas className="desk-phone-canvas" dark={dark} ringing={callPhase === 'ringing'}>{call}</PhoneCanvas>
                  </Suspense>
                </div>
              ) : (
                <div className="desk-phone is-flat" aria-label="Phone call" aria-hidden={!showPhone}><div className="ph-frame">{call}</div></div>
              );
            })()}

            <div className="desk-centre">
              <div className="desk-map">
                <Suspense fallback={<div className="rainmap"><div className="rainmap-frame"><p className="rainmap-loading" role="status">Loading map…</p></div></div>}>
                  <RainMap
                    reports={reports} current={current} farmer={FARMER} dark={dark} padding={wide ? MAP_PADDING : null}
                    layer={mapLayer === 'none' ? null : mapLayer} year={Number(scenario.date.slice(0, 4))}
                    onLayerChange={setMapLayer} focus={mapFocus} onDistrictPick={(name) => openDistrict(name)}
                    extrude={map3d} onExtrude={setMap3d}
                  />
                </Suspense>
              </div>
              {current && <div className="desk-report"><ReportCard current={current} farmer={FARMER} collapsible /></div>}
              {tab !== 'map' && (
                <section key={tab} className={`desk-sheet sheet-${tab}`} aria-label={tab === 'tm' ? 'Time Machine' : tab === 'data' ? 'Data' : tab === 'village' ? 'Village' : tab === 'district' ? 'District report card' : 'Thunder distance'}>
                  <button type="button" className="sheet-close" onClick={() => setTab('map')} aria-label="Close and show the map">
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                  </button>
                  {tab === 'tm' ? (
                    <>
                      <h2 className="panel-title">Time Machine, {scenario.date.startsWith('2025') ? 'May 2025' : 'June 2015'}</h2>
                      <TimeMachine active jumpToken={tmJump} year={scenario.date.startsWith('2025') ? 2025 : 2015} />
                    </>
                  ) : tab === 'data' ? (
                    <>
                      <h2 className="panel-title">Data</h2>
                      <Suspense fallback={<div className="proof-skeleton" role="status" aria-label="Loading the Data desk"><span /><span /><span /></div>}>
                        <DataDesk
                          district={district ?? FARMER.district} year={Number(scenario.date.slice(0, 4))} layer={mapLayer === 'none' ? DEFAULT_LAYER : mapLayer}
                          onLayerChange={setMapLayer} reports={reports} dark={dark}
                          onExtrudeMap={() => { if (mapLayer === 'none') setMapLayer(DEFAULT_LAYER); setMap3d(true); setTab('map'); }}
                        />
                      </Suspense>
                    </>
                  ) : tab === 'village' ? <VillageCard village={village} /> : tab === 'district' ? <DistrictCard name={district} /> : <Thunder />}
                </section>
              )}
              {searchOpen && (
                <VillageSearch
                  onClose={() => setSearchOpen(false)}
                  onPickDistrict={(d) => { setSearchOpen(false); openDistrict(d.district, d.temperature?.cell); }}
                  onPick={(v) => {
                    setSearchOpen(false);
                    setVillage(v);
                    setMapFocus({ lat: v.lat, lon: v.lon, zoom: 12, key: Date.now() });
                    setTab('village');
                  }}
                />
              )}
              {helpOpen && (
                <ShortcutCard onClose={() => setHelpOpen(false)}>
                  <Status config={config} usingMock={usingMock} hindiVoice={hindiVoice} />
                </ShortcutCard>
              )}
            </div>

            <aside className="desk-sabha" aria-label="Megh Sabha" aria-hidden={!showSabha}>
              <MeghSabha
                report={confirmed}
                farmerId={FARMER.id}
                crop={asked?.crop ?? scenario.crop}
                question={asked?.question ?? scenario.question}
                lang={callLang}
                place={place}
                date={scenario.date}
                alwaysFallback={Boolean(demo)}
                llm={Boolean(config?.llm)}
                onSpeech={onSabhaSpeech}
                onFinished={onSabhaFinished}
                onDemo={startDemo}
                onJeeraDemo={startJeeraDemo}
                debate={stageMode}
                debateToken={debateToken}
              />
            </aside>
          </section>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner wrap">
          <p className="footer-brand">MEGHNAAD <span lang="hi">मेघनाद</span></p>
          <nav className="footer-nav" aria-label="Footer">
            {ROUTES.map((r) => <a key={r.path} href={`#${r.path}`}>{r.label}</a>)}
          </nav>
          <p className="footer-credits">
            Earth imagery: NASA Visible Earth, public domain. Map data © OpenStreetMap contributors. 3D models made for
            MEGHNAAD in Blender. Every number in the console links to its source.
          </p>
          <p className="footer-credits">
            Data: IMD; NASA (GPM IMERG, GRACE and GRACE-FO, TRMM LIS, POWER, MODIS); ESA (CCI Soil Moisture, WorldCover);
            ISRIC SoilGrids; Copernicus DEM; Open-Meteo; CHIRPS; NOAA (IBTrACS); OpenStreetMap; DataMeet; geoBoundaries.
          </p>
          <p className="footer-credits">
            Made by team Deku_Developers for the Scaler × Wispr Flow “India Runs on Voice” hackathon, Round 2.
          </p>
        </div>
      </footer>

      <div className="curtain" ref={curtain} aria-hidden="true"><span>MEGHNAAD</span></div>
      {webgl && (
        <Suspense fallback={null}>
          <Port3D active={shown !== '/console'} />
        </Suspense>
      )}
      {demo && <Caption line={caption} />}
      {overlay?.kind === 'seed' && <SeedBag key={overlay.key} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'gauge' && <GaugeReading key={overlay.key} report={overlay.report} readBack={overlay.readBack} error={overlay.error} onDone={() => gaugeDone(overlay.report)} />}
      {overlay?.kind === 'vote' && <VotePanel key={overlay.key} fresh={Boolean(overlay.fresh)} onClose={() => setOverlay(null)} onError={toast} />}
      {overlay?.kind === 'rain' && <RainingNow key={overlay.key} onClose={() => setOverlay(null)} onPick={(p) => pickPlace(p, null)} onError={toast} placesRef={placesRef} />}
      {stageMode && <StageBar onCommand={onStage} />}
      <Toasts toasts={toasts} onDismiss={(id) => setToasts((ts) => ts.filter((t) => t.id !== id))} />
    </div>
    </ScenarioContext.Provider>
  );
}
