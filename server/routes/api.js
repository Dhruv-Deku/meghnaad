// All /api endpoints. Shapes follow docs/TEAM-GUIDE.md section 9 (the team contract).
import { Router } from 'express';
import { farmer } from '../lib/data.js';
import { findVillageInText } from '../lib/villages.js';
import { allReports, addReport, neighbourCheck } from '../lib/reports.js';
import { parseReport } from '../parser/index.js';
import { placeholderSabha } from './sabha-placeholder.js';
import { timeMachine } from './timemachine.js';

export const api = Router();

const keys = () => ({ sarvam: Boolean(process.env.SARVAM_API_KEY), llm: Boolean(process.env.LLM_API_KEY) });

api.get('/config', (_req, res) => res.json(keys()));

api.post('/report', (req, res) => {
  const { farmerId = 'ramesh', text = '', missedCalls = null, lang } = req.body ?? {};
  if (typeof text !== 'string' || text.length > 1000) return res.status(400).json({ error: 'text must be a string under 1000 characters' });
  const f = farmer(farmerId);
  const calls = missedCalls == null ? null : Number(missedCalls);
  if (calls != null && ![1, 2, 3].includes(calls)) return res.status(400).json({ error: 'missedCalls must be 1, 2 or 3' });

  const { report, readBack, clarify } = parseReport({ text, missedCalls: calls, lang: lang ?? f.lang });
  const place = findVillageInText(text) ?? { village: f.village, lat: f.lat, lon: f.lon, candidates: [] };
  const check = neighbourCheck(place.lat, place.lon, report.rainMm);
  const trust = report.flags.length ? 0.05 : check.trust;

  Object.assign(report, { village: place.village, lat: place.lat, lon: place.lon, villageCandidates: place.candidates });
  addReport({ farmerId: f.id, village: place.village, lat: place.lat, lon: place.lon, rainMm: report.rainMm,
    trust, provisional: report.provisional, flags: report.flags });
  res.json({ report, readBack, clarify, crowd: check });
});

api.get('/reports', (_req, res) => res.json(allReports()));

api.post('/sabha', (req, res) => {
  const { farmerId = 'ramesh', crop, question = 'sow' } = req.body ?? {};
  res.json(placeholderSabha(farmer(farmerId), crop, question));
});

api.get('/timemachine', (_req, res) => {
  const tm = timeMachine();
  if (!tm) return res.status(503).json({ error: 'time machine data missing' });
  res.json(tm);
});

// Sarvam proxies arrive in B3. Without a key they must answer 501, never crash.
for (const path of ['/stt', '/tts']) {
  api.post(path, (_req, res) => {
    if (!keys().sarvam) return res.status(501).json({ error: 'key not set' });
    res.status(501).json({ error: 'not implemented yet' });
  });
}

api.use((_req, res) => res.status(404).json({ error: 'unknown endpoint' }));
