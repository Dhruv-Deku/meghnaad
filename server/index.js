// MEGHNAAD server: the API on /api and the built React app (web/dist) on everything else.
// Starts with no .env and no keys; keys only upgrade voice and wording.
import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR } from './lib/data.js';
import { api } from './routes/api.js';

const PORT = Number(process.env.PORT) || 3000;
const WEB_DIST = join(SERVER_DIR, '..', 'web', 'dist');
const WEB_PUBLIC = join(SERVER_DIR, '..', 'web', 'public');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use('/api', api);

if (existsSync(join(WEB_DIST, 'index.html'))) {
  app.use(express.static(WEB_DIST));
  app.get('/{*path}', (_req, res) => res.sendFile(join(WEB_DIST, 'index.html')));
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

app.listen(PORT, () => {
  const k = [process.env.SARVAM_API_KEY && 'Sarvam', process.env.LLM_API_KEY && 'LLM'].filter(Boolean);
  console.log(`MEGHNAAD on http://localhost:${PORT}  (keys: ${k.length ? k.join(', ') : 'none, keyless mode'})`);
});
