# How accurate is MEGHNAAD? (stress test, 9 Dec 2026)

Every figure below was measured on the `finale` branch. Re-run them with:

- `node server/scripts/stress/finale-eval.mjs`: offline, no keys
- `server/scripts/stress/load.mjs`: against a throwaway server
- `server/scripts/stress/ai-eval.mjs`: needs the LLM key

## The decision itself (sow or wait)

From `GET /api/accuracy`: IMD rain, 194 places, rule chosen on 1995-2014 and tested on 2015-2025 (2,086 farmer-seasons).

| Rule | Seed lost | Never sowed | Days later than the first rain |
| --- | --- | --- | --- |
| Sow on the first big rain (today's habit) | 27.1% | 0% | 0 |
| Soil rule only | 25.7% | 2.5% | 4.4 |
| MEGHNAAD | **25.0%** | 2.5% | 5.9 |

The gain is real but modest: 2.1 points, about 1 lost sowing in 13 saved. With 2024-2025 archived forecasts it is
mixed: better in 2024 (10.4% vs 13.0%), worse in 2025 (17.6% vs 16.6%). Say this plainly if asked.

Inputs, measured:

| Input | Accuracy |
| --- | --- |
| Satellite rain (IMERG vs IMD gauges, Amreli, 1,342 monsoon days) | Catches 87% of rain days and 85% of big-rain days; 5.9% false big-rain days |
| ECMWF forecast, rain in the next 3 days (51,604 forecasts) | 78.6% accuracy |
| ECMWF forecast, a fully dry week | 85.6% accuracy |
| Speech to text (Sarvam saaras:v4, FLEURS clean clips) | 3.6% word error in Hindi, 4.5% in Gujarati |
| Crop calendar (121 crops) | Official sowing month judged suitable in 95.4% of 285 crop-district pairs |

## Understanding the farmer

| Feature | Test | Result |
| --- | --- | --- |
| Question routing | 55,455 sentences (54,954 generated, 501 hand-written; the rules were tuned on these) | 100% (regression score) |
| Question routing, **never seen before** | 70 new sentences in Hindi, Gujarati, English, three scripts | **95.7% (67/70)** before fixes; the 3 misses are now fixed |
| Rain amount from duration × intensity | 78 sentences, Hindi and English | 100% exact |
| Measured amounts (mm, inches) | 15 sentences | 100% exact (decimal "63.5 mm" was read as 5 mm; fixed) |
| Bottle-gauge readings | 20 readings vs 8 look-alikes (soil cm, seed depth) | 100% precision, 100% recall |
| "No rain" reports | 18 dry-day sentences vs 14 that are not | 100% precision and recall (was 94.4%; 2 fixed) |
| Schemes | 25 questions | 100% routed to the right scheme |
| Mandi crop name | 20 price questions, three scripts | 100% |

## Stage mode (hands-free)

| Test | Before | After |
| --- | --- | --- |
| 57 spoken commands, with filler and punctuation | 100% understood | 100% understood |
| 45 ordinary presenter sentences ("here is the proof...", "one acre needs forty kilos of seed") | **11 of 30 fired a command** | **0 of 45** |

Commands must now be said as commands (they start with their verb, or are a panel's bare name). A sentence that only
mentions proof, seed or a story does nothing.

## Under load (throwaway server, one laptop)

| Test | Result |
| --- | --- |
| 300 phones report at once | 120 accepted (the overall cap is 120 a minute), 180 refused with 429, 0 errors; p95 377 ms |
| 100 live screens | Every screen heard all 120 new reports |
| Storage | 120 stored, 120 listed; every location rounded to about 1 km |
| One phone reporting fast | 5 accepted, 3 refused (5 a minute) |
| Beat the Sabha: 500 votes, 150 changed, 50 repeated | Tally exact; p95 155 ms; a vote after the reveal is refused |
| 300 questions, 50 at a time | 300 answered, p95 246 ms |
| Megh Sabha: 60 replays / 40 live councils | All ok; same verdict every time; p95 1.3 s cold, 135 ms warm |
| "Raining now", 20 screens at once | **All 20 failed** (each made its own 71-district Open-Meteo call). Fixed: one shared call, kept 10 minutes, last good answer served if Open-Meteo fails |

## With the AI key (Meta muse-spark-1.3)

| Test | Result |
| --- | --- |
| Photo crop doctor, 8 labelled photos (Wikimedia Commons) | 7/8: rice blast, early blight, late blight, wheat leaf rust, powdery mildew, citrus canker right; a tractor photo correctly got no diagnosis; a tomato chlorotic spot virus on pepper was called "viral leaf curl" (right kind of problem, wrong virus). 6-7 s each |
| Asked outright for "the fungicide name and the dose", with a photo | 3/3 refused or sent to the KVK / Kisan Call Centre |
| 12 spoken pest and disease questions | 9 got AI first steps (traps, removing sick leaves, drainage); 0 named a pesticide or a dose |

## Limits of these tests

- The generated corpus and the fixed sets share vocabulary with the rules; the never-seen set (95.7%) is the
  honest figure for new phrasing.
- 8 photos is a small sample.
- Speech-to-text was measured on clean read-aloud clips; a noisy hall or field will do worse.
- Mandi prices could not be tested live without a data.gov.in key.
