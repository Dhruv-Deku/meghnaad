// MEGHNAAD server: the API on /api and the built React app (web/dist) on everything else.
// Starts with no .env and no keys; keys only upgrade voice and wording.
import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR, farmer } from './lib/data.js';
import { api } from './routes/api.js';
import { ensemble, forecast, nasaPower, todayIST } from './lib/live.js';
import { addDays } from './lib/calendar.js';
import { searchAll } from './lib/villages-india.js';
import { warmTranslations } from './lib/ask.js';
import { warmLine, startReminders } from './lib/exotel.js';
import { attachLineStream } from './lib/linestream.js';

const PORT = Number(process.env.PORT) || 3000;
const WEB_DIST = join(SERVER_DIR, '..', 'web', 'dist');
const WEB_PUBLIC = join(SERVER_DIR, '..', 'web', 'public');

const app = express();
app.disable('x-powered-by');
// Bodies up to 2 MB; the crop doctor's photo route reads its own, larger body.
const smallJson = express.json({ limit: '2mb' });
app.use((req, res, next) => (req.path === '/api/photo' ? next() : smallJson(req, res, next)));
app.use('/api', api);

if (existsSync(join(WEB_DIST, 'index.html'))) {
  // The page itself is always checked for a new build (a stage laptop must never show yesterday's app);
  // the hashed files it loads never change, so they are cached for a year.
  const noCache = (res) => res.set('Cache-Control', 'no-cache');
  app.use(express.static(WEB_DIST, { setHeaders: (res, path) => {
    if (path.endsWith('.html')) noCache(res);
    else if (/[\\/]assets[\\/]/.test(path)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  } }));
  app.get('/{*path}', (_req, res) => { noCache(res); res.sendFile(join(WEB_DIST, 'index.html')); });
} else {
  // The frontend isn't built yet: serve the shared data files and a small status page.
  app.use(express.static(existsSync(WEB_DIST) ? WEB_DIST : WEB_PUBLIC));
  app.get('/', (_req, res) => res.type('html').send(`<!doctype html><meta charset="utf-8">
<title>MEGHNAAD</title><body style="font-family:system-ui;background:#0b1a2e;color:#e6edf6;padding:40px">
<h1>MEGHNAAD server is running</h1><p>The frontend (web/) hasn't been built yet. API:</p>
<ul>${['GET /api/config', 'POST /api/report', 'GET /api/reports', 'POST /api/sabha', 'GET /api/timemachine']
    .map((e) => `<li><code>${e}</code></li>`).join('')}</ul></body>`));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status ?? 500).json({ error: err.expose ? err.message : 'server error' });
});

const server = app.listen(PORT, () => {
  const k = [process.env.SARVAM_API_KEY && 'Sarvam', process.env.LLM_API_KEY && 'LLM'].filter(Boolean);
  console.log(`MEGHNAAD on http://localhost:${PORT}  (keys: ${k.length ? k.join(', ') : 'none, keyless mode'})`);
});
// The phone line's live conversation (Exotel Voicebot) arrives as a WebSocket on the same port.
attachLineStream(server);

// Live answers are cached for an hour (lib/live.js); fetch them now and every 50 minutes for the demo
// farmer, so nobody waits 5-10 s for the first Megh Sabha. Offline or failing, the cached files answer.
const warm = () => {
  const f = farmer('ramesh');
  const d = todayIST();
  return Promise.allSettled([ensemble(f.lat, f.lon), forecast(f.lat, f.lon), nasaPower(f.lat, f.lon, addDays(d, -8), d)]);
};
// The village tables load on first use (about 3 s); load them now so "Rajkot mein..." answers at once.
setTimeout(() => searchAll('chital', { limit: 1 }), 0);

if (process.env.MEGHNAAD_OFFLINE !== '1' && process.env.NODE_ENV !== 'test') {
  warm();
  setInterval(warm, 50 * 60_000).unref();
  // LLM translation (no Sarvam key): the place hint in each spoken language, once, in the background.
  setTimeout(() => warmTranslations().catch(() => {}), 5000).unref();
  setTimeout(() => warmLine().catch(() => {}), 8000).unref();
  startReminders();                     // promised call-backs, placed when due
}
