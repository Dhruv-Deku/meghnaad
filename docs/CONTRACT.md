# MEGHNAAD API contract (v2, live)

This is the current contract. It extends section 9 of TEAM-GUIDE.md: everything there still works,
and the additions below are optional. **If this file and the guide disagree, this file wins.**

## What changed in v2 (B2, 28 Nov)

1. **`date` is optional everywhere.** Leave it out for "today" (live mode). Pass a past monsoon date
   (e.g. `"2015-06-25"`) to **replay** a real day: every agent then uses the real data for that day.
2. **`GET /api/config`** now also returns `today` and ready-made `scenarios` for the UI:
   ```json
   { "sarvam": false, "llm": false, "today": "2026-11-28",
     "scenarios": [
       { "id": "monsoon-2015", "label": "Monsoon replay: Amreli, 25 June 2015", "date": "2015-06-25", "crop": "groundnut", "question": "sow", "mode": "replay" },
       { "id": "live", "label": "Live today: 2026-11-28", "date": "2026-11-28", "crop": "jeera", "question": "sow", "mode": "live" } ] }
   ```
3. **`POST /api/report`** accepts `date`; the response `report` also has `id`, `date`, `village`, `lat`, `lon`.
4. **`GET /api/reports?date=YYYY-MM-DD`** returns the reports for that day (replay days come with simulated
   neighbour reports interpolated from real IMD gauge data, each flagged `simulated: true`; one obvious fake
   has `flags: ["contradicts_neighbours"]` and `trust: 0.05`, show it greyed/struck through).
5. **`POST /api/sabha`** body: `{ farmerId, crop: "groundnut"|"jeera"|"wheat", question: "sow"|"irrigate"|"spray"|"frost"|"harvest", date? }`.
   It uses the farmer's latest report for that date automatically, so call it **after** `/api/report`.
   Takes 1.5 to 3 s live (it calls NASA and Open-Meteo), about 30 ms offline. Show a loading state.

## /api/sabha response

```json
{
  "scenario": { "date": "2015-06-25", "mode": "replay", "village": "Chital", "crop": "groundnut", "question": "sow", "reportId": "r-..." },
  "agents": [
    { "name": "Satellite", "verdict": "confirms", "line": "Satellites saw about 127 mm, which matches the farmer's 120 mm.",
      "numbers": [ { "label": "Satellite rain (heaviest of last 2 days)", "value": 126.9, "unit": "mm", "source": "NASA GPM IMERG via NASA POWER (live)" } ] },
    { "name": "Physics",   "verdict": "dry_spell_likely", "line": "...", "numbers": [ ... ] },
    { "name": "Crowd",     "verdict": "trusted",          "line": "...", "numbers": [ ... ] },
    { "name": "Folk",      "verdict": "predicts_wet_season", "line": "...", "numbers": [ ... ] }
  ],
  "referee": {
    "advice": "wait", "waitDays": 4, "dryRiskPct": 67, "couplet": null,
    "reason": "dry_spell_risk", "drivenBy": "Physics", "go": false, "fusedRainMm": 135.4,
    "folkAgrees": false, "warnings": [], "rules": [ { "rule": "...", "source": "...", "url": "..." } ]
  },
  "speech": { "text": "Ramesh bhai, mitti mein nami hai, par agle do hafte mein 67 pratishat sookhe ka khatra hai. Chaar din ruko, main khud call karunga.", "lang": "hi-IN" },
  "folk": { "id": "holi-wind", "poet": "Bhadli (Saurashtra)", "text": null, "roman": null, "meaning": "...", "source": { "title": "...", "url": "..." }, "verdict": "predicts_wet_season", "agreesWithScience": false },
  "ms": 1555
}
```

**For the UI:**
- `referee.go` is `true` for "do it" advice (green) and `false` for wait / don't (amber). Use it instead of listing advice values.
- `referee.advice` values: `sow`, `wait`, `too_late`, `irrigate`, `skip_irrigation`, `spray`, `dont_spray`, `protect_frost`, `no_frost`.
- `referee.dryRiskPct` is `null` for irrigated rabi crops (jeera, wheat): hide the risk badge then.
- `referee.couplet` is set only when the folk saying agrees with the science: show it in italics and it's also in `speech.text`.
- `referee.warnings` may contain `report_rejected` (show the fake-report moment) and `blight_weather` (jeera).
- `referee.rules` lists the sourced agronomy rules behind the decision: perfect for a "Why?" popover.
- Agent `verdict` values: Satellite `confirms | sees_less | sees_more | rain_seen | dry | no_data`;
  Physics `dry_spell_likely | rain_coming | stable | dry_and_stable`; Crowd `trusted | doubtful | rejected | neighbours_only | no_reports`;
  Folk `predicts_rain_soon | predicts_wet_season | predicts_dry_season | predicts_good_season | predicts_crop_loss | predicts_good_rabi | no_match`.

## Golden path A, updated to match the real 2015 data

Replay date **2015-06-25** (pass `date` on both calls). The real rain near Chital that day was about
120 to 160 mm (IMD gauges 136 mm, NASA satellite 127 mm), so Ramesh's lines change from "half an hour":

1. Ramesh gives **3 missed calls** (downpour).
2. MEGHNAAD: *"Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Baarish kitni der hui?"*
3. Ramesh: *"Do ghante moosladhaar hui."*
4. MEGHNAAD: *"Khet mein paani ruka? Mitti kitni geeli hai?"*
5. Ramesh: *"Haan, khet mein paani bhar gaya."*
6. Read-back from the server: *"Maine suna: do ghante moosladhaar baarish, khet mein paani bhara. Sahi hai?"* Ramesh: *"Haan."*
7. Sabha: Satellite confirms (~127 mm), Crowd trusts (9 neighbours, ~156 mm), Physics: soil full but 67% of the
   30 monsoons before 2015 had a 10-day dry spell after the sowing rain → **WAIT 4 DAYS**.
8. Speech: *"Ramesh bhai, mitti mein nami hai, par agle do hafte mein 67 pratishat sookhe ka khatra hai. Chaar din ruko, main khud call karunga."*
9. Time Machine (`/api/timemachine`): what really happened next: **27 days with no rain** from 26 June 2015.

Golden path B (live, no `date`): *"Kal jeera boun?"* → `crop: "jeera", question: "sow"`.

## v2.1 additions (28 Nov, evening)

- **Third scenario** in `/api/config`: `premonsoon-2025` (date `2025-05-22`). On that day both forecast
  models predicted rain (ECMWF 18.6 mm, GFS 42.6 mm over 7 days); IMD gauges show none fell for 15 days.
  MEGHNAAD says wait (pre-monsoon shower, groundnut season starts in June). Great "forecasts can be wrong" moment.
- **`referee.dryRisk14Pct`**: dry-spell risk using the Amreli contingency plan's official definition
  (2 weeks under 2.5 mm/day), shown next to MEGHNAAD's cautious 10-day `dryRiskPct`. Show both.
- **`referee.forecastThen`** (replays from 2024 on): what the models forecast on that day,
  e.g. `{ "ecmwf_ifs025": { "weekMm": 18.6, "dryDays": 4 }, "gfs_seamless": { "weekMm": 42.6, "dryDays": 3 } }`.
- **`GET /api/scoreboard`**: folk sayings scored against measured Amreli data, 2010-2025. Each row has
  `id, poet, meaning, status (scored | sign_never_appeared | not_testable), timesSignAppeared, timesRight,
  hitRatePct, baseRatePct, outcome, note, cases`. Show hit rate vs base rate as two bars; always show `note`.
  Headline: Friday-Saturday clouds were followed by rain 62% of the time vs 20% after an ordinary Saturday.
- **`GET /api/events`**: Server-Sent Events. `new EventSource('/api/events')`, listen for `report` events
  (same object as `/api/reports` items) and drop a raindrop live. Use for the "judges' phones join live" moment.

## v2.2 additions

- **`GET /api/facts`** → `{ local: [...], national: [...] }`. Each fact: `{ id, text, value, unit, source, url?, note? }`.
  `local` facts are computed from our data (Amreli false starts 34% vs India 9%, 27 dry days after the 2015 flood,
  1 of 33 nearby open-archive gauges still publishing, 35 storms since 1980, 85% median cropland...).
  `national` facts were checked against their sources (14.6 crore holdings, 51% rainfed, 731 KVKs, NCRB lightning deaths...).
  Perfect for a "Why MEGHNAAD" panel and the video's opening.
- **`/api/report` → `report.villageFacts`**: `{ croplandPct, builtPct, elevM, slopeDeg, flatPct }` for the village.
  The same fields are now properties on every feature in `web/public/amreli-villages.json`, so the map can
  colour villages by cropland or flatness.
- **`/api/timemachine` → `storm`**: the depression behind the June 2015 rain (passed 24 km from Chital, NOAA IBTrACS).

## v2.4 additions

- Every `/api/villages` result now has **`land`**: `{ croplandPct, builtPct, elevM, slopeDeg, flatPct }` for
  **227,097 villages in 9 states** (ESA WorldCover 10 m + Copernicus 30 m elevation). Show it on the village card:
  "94% farmland, 157 m, 55% flat land (water stands longer)". Plantation states (Kerala, Goa, Sikkim) show low
  cropland because the land map counts plantations as trees.

## v2.5 additions (soil, climate, villages)

- **Soil for 220,144 villages** (SoilGrids 2.0 + Saxton & Rawls 2006). `/api/villages` results now carry
  `soil: { texture, clayPct, sandPct, siltPct, organicCarbonPct, fieldCapacityPct, wiltingPointPct, awcMm }`.
  The Physics agent uses the farmer's own village soil for the soil-water bucket.
- **`/api/villages?q=` searches all of India**: DataMeet boundaries for 9 states plus 279,102 OpenStreetMap
  villages/towns in all 36 states/UTs, and **Indian scripts** (e.g. `?q=ಗುಂಡ್ಲುಪೇಟೆ`). Results have `source:
  "datameet" | "osm"`; OSM results may include `localNames` like `{ kn: "...", te: "..." }`.
- **`/api/districts`** now also has `temperature` (monthly max/min normals, heat days >= 40 C, cold nights <= 4 C,
  hottest/coldest, warming per decade since 1951) and `rainDays` (IMD categories: rainy >= 2.5 mm, heavy >= 64.5,
  very heavy >= 115.6, extremely heavy >= 204.5 mm per decade; median longest monsoon dry spell; heavy-rain trend).

## v2.6 additions (lightning)

- **`GET /api/lightning?lat=21.74&lon=71.23`** → `{ flashesPerKm2Year, indiaMedian, vsIndia, source }` for any point in
  India (NASA TRMM LIS 0.1 deg climatology, 1998-2013).
- `/api/report` → `report.lightning` for the reporting village; `/api/villages` results carry `lightning` (flashes/km2/yr).
- `/api/districts` → `lightning: { flashesPerKm2Year, maxFlashesPerKm2Year, monthlySharePct[12], seasonMonths,
  peakMonth, hourlySharePct[24], peakHourLocal, afternoonEveningSharePct, indiaRank }`. Great for the thunder screen:
  "In your district 85% of lightning strikes between noon and 9 pm, peaking at 2 pm in September."

## v2.7 additions (satellite soil moisture)

- Replays (2014-2024, 15 May - 31 Aug) now include two Physics numbers measured by satellite:
  **"Satellite topsoil moisture"** (m³/m³, district mean) and **"Change over the last 7 days"** (ESA CCI SM v09.2).
  For the June 2015 story: 0.39 on 25 June, down to about 0.21-0.24 for three weeks, back up after 20 July.

## v2.8 additions (GRACE water storage)

- `/api/districts` → `waterStorage: { trendCmPerYear, last12MonthsCm, lowestCm, lowestMonth }` (NASA/JPL GRACE &
  GRACE-FO, 2002-2026; total water storage = groundwater + soil + surface water; ~300 km resolution).
- **`GET /api/water-storage?district=Amreli`** → monthly series (cm) for a chart. Amreli +2.3 cm/yr (rising);
  Punjab-Haryana farm districts about -6 cm/yr (groundwater pumping).

## v2.9 additions

- Satellite soil moisture now covers **25 sowing seasons (2000-2024)**. Replays add a Physics number
  **"Wetter than this share of the previous N years (same week)"** (%, earlier years only). The 2015 story:
  89% on 25 June (looked perfect for sowing), 4% on 10 July (drier than 96% of past years).

## v3.0 additions (NASA IMERG, all India)

- Satellite card in replays adds **"Satellite rain, <district> district average"** (NASA GPM IMERG Final V07,
  daily, 2001-2025, 15 May - 31 Oct).
- `/api/districts` → `satelliteVsGauges: { medianDiffPct, medianAbsDiffPct, years: { "2015": { imergMm, imdMm, diffPct } } }`.
  Across 17,539 district-monsoons the satellite differed from IMD's gauges by a median 17%, and by over 25% in 35%.
  Amreli: satellite over-counts by a median 27%.

## v3.1 addition

- **`GET /api/series?district=Amreli&year=2015`** → `{ dates (15 May - 31 Oct), rainMm (NASA IMERG, district mean),
  soilMoisture (ESA CCI, m3/m3), sources }` for Time Machine charts. Rain 2001-2025, soil moisture 2000-2024.
- **`GET /api/ndvi`** → `{ source, box, series: [{ date, ndvi }] }` NASA MODIS greenness around Amreli, every
  16 days 2000-2025.

## v3.2 additions (B3: Sarvam voice + LLM, all optional)

- **`POST /api/stt?lang=hi-IN&mode=codemix`** with the raw recording as the body (`Content-Type: audio/webm`,
  `audio/wav`, `audio/mpeg`; max 10 MB, keep clips under 15 s) → `{ transcript, languageCode, source }`
  (Sarvam saaras:v4). `lang=unknown` lets Sarvam detect the language. 501 `{ error: "key not set" }` without a key.
- **`POST /api/tts`** `{ text, lang, speaker?, pace? }` → `audio/mpeg` bytes (Sarvam bulbul:v3). Header
  `X-Cached: true` when served from the disk cache (free). 501 without a key; 429 when the daily limit is used up.
- **`GET /api/config`** adds `sarvamQuota: { used, limit, left }` and `llmModel`.
- **`/api/sabha` stays template-worded and fast.** To get friendlier on-screen agent lines, show the result at once,
  then `POST /api/phrase` with the same JSON body; about 6-10 s later you get it back with `phrasing: "llm"` (or
  `"template"` plus `phrasingNote` if the LLM was unavailable). Numbers never change; **the spoken `speech.text` is
  never reworded** (an LLM rewrite once dropped a jeera over-watering warning). `{ llm: true }` on /api/sabha does both
  in one slower call.
- `/api/report`: when the rules understand under half of a sentence, the LLM (if set) fills only the missing fields;
  millimetres are still computed by our rates. `report.source` becomes `"rule-parser+llm"`.
- Crowd agent: a report with no rain amount yet now gets `verdict: "no_amount"` instead of being rejected.
- Voice flow suggestion: use `/api/stt` + `/api/tts` when `/api/config` says `sarvam: true`, otherwise the
  browser's Web Speech API and speechSynthesis.

## v3.3: measured accuracy, and replays no longer wait on history alone (29 Nov)

We backtested the advice against IMD rain-gauge data (scripts in `server/scripts/`, results in
`server/data/cache/`). What changed for the frontend:

- **Replay "wait" now needs a forecast made that day.** The old replay rule waited whenever 50% or more of
  the past 30 monsoons had a false start. That number is the same every day, so the farmer is told to wait
  forever: 39% of farmers would never have sown (2015-2025, 194 places). Now:
  - `referee.dryRiskPct` / `dryRisk14Pct` keep their meaning. In replays they are **history**, not a forecast.
  - **New `referee.decisionRiskPct`**: the risk the decision used. Live: the ensemble risk (same as
    `dryRiskPct`). Replay from 2024: % of the 2 archived forecasts showing a fully dry week (0, 50 or 100).
    Replay before 2024: `null` (no forecast archive).
  - **New `referee.decisionBasis`**: `"ensemble"`, `"forecast_that_day"` or `null`.
  - **New reason `soil_ready_no_forecast`** (advice `sow`): soil is ready, no forecast exists for that date,
    and the history risk is read out as a warning. **2015-06-25 now gives this**, not "wait 4 days".
  - Suggested label: when `decisionBasis` is `null`, show the risk as "History (30 monsoons): 67%",
    not "Dry-spell risk".
- **New reason `before_usual_onset`** (advice `wait`, `waitDays` = days to that date): soil is ready, but the
  date is before the usual monsoon start here. **New `referee.usualOnset`** (`YYYY-MM-DD`): the median onset
  over the 30 monsoons before that year. This is the one rule the backtest showed helps.
- **No replay "wait saves the seed" hero day.** We looked for one at Chital and did not find an honest example.
  On 2025-06-23 one forecast showed a dry week and MEGHNAAD would say wait 4 days, but 30 mm fell at Chital
  3 days later. The rules that help do so on average across thousands of farmer-seasons, not on one dramatic
  day. Demo story: 2015 is the problem (storm, farmers sowed, 27 dry days; no forecast existed). Live mode is
  the product (today's real 15-day ensemble). `/api/accuracy` is the proof.
- **New `GET /api/accuracy`** → `{ speech, satellite, forecasts, sowingAdvice: { firstRain, soilRule, meghnaad, oldReplayRule }, forecastWaiting }`,
  for an "Is it accurate?" screen. Each result has `seedLostPct`, `neverSowedPct` and `avgDaysLate`.
  Show the numbers with their notes:
  - **Speech:** Sarvam saaras:v4 on 100 real recordings (Google FLEURS). Words wrong: Hindi 3.6%,
    Gujarati 4.5%, Marathi 3.6%, Kannada 8.7%, Telugu 11.7%. These are clean read-aloud sentences, not noisy calls.
  - **Satellite:** at Amreli, Jun-Sep 2015-2025, NASA IMERG saw rain on 87% of gauge rain days, and over 25 mm on
    85% of the days the gauges had 50 mm or more.
  - **Forecasts:** 194 places, 2024-25 monsoons (51,600 forecast days). ECMWF "rain in the next 3 days": right 79%
    of the time, catches 88% of rain, 21% false alarms. A fully dry week: catches 63%, with 37% false alarms.
  - **Sowing advice**, 2,086 farmer-seasons, 2015-2025, rule chosen on 1995-2014: seed lost after sowing on the
    first rain 27.1%; with MEGHNAAD's soil and usual-onset rules 25.0%, about 6 days later on average.
    7-day forecasts added no measurable gain; the seed-killing dry spells mostly start after day 7.
- `"khet bhar gaya"` / `"ખેતર ભરાયું"` now sets `waterlogging: true` (no need to say "paani").

## v3.4: the farmer can say anything (29 Nov)

- **`POST /api/ask`** `{ farmerId, text, lang, date? }` → `{ intent, subtype?, crop?, question?, speech: { text, lang } | null, sources, via, id }`.
  `intent` is one of:
  - `rain_report`: continue with the rain questions.
  - `decision`: run the Sabha with `crop` (or the scenario's) and `question`.
  - `forecast`: rain, wind, temp or usual monsoon start.
  - `event`: hail, flood, storm, lightning, pest, disease, lodging or wilting; it is logged.
  - `answer`: an LLM answer from our facts, with every number checked.
  - `handoff`: chemical, fertiliser, money, insurance, a crop we don't cover, or unknown.
  - `done`.

  `via` is `rules` (instant, no key) or `llm`. Hail and flood answers give the PMFBY rule (report within
  72 hours on 14447). Pests, chemicals and the rest give the Kisan Call Centre (1800-180-1551). Answers are
  Roman Hinglish or English; a Gujarati call gets Hinglish answers for now.
- **`GET /api/asks?date=`**: everything farmers asked, newest first; also pushed live as SSE `ask` events.
  A panel "What farmers asked (and what went to the helpline)" would show the questions we can't answer yet.
- **Call flow** (`web/src/callFlow.js`): the call now opens with "Bataiye, kya hua? Baarish kitni der hui, ya kuch
  aur poochna hai?". New phases are `open`, `routing`, `answer`, `deciding` and `bye`. A rain report asks only the
  questions not yet answered. A decision calls `App.onAsk({ crop, question })` and the Sabha answers for that
  crop. Other answers are spoken, then "Aur kuch poochna hai?". If `/api/ask` fails, the call carries on as a
  rain report.
- **Fixed:** every request had 4 s, and a cold Sabha takes 5-10 s, so the screen silently showed the bundled
  2015 groundnut answer. The Sabha now has 25 s and the report 15 s. Bundled answers only stand in for the
  question and day they were recorded for.
- **Known glitch:** "Type the answer instead" sometimes needs two clicks.

## v3.5: crop knowledge for 121 crops (29 Nov)

- **New `/api/ask` intent `crop_info`** with `speech` (spoken like any answer; no frontend change needed) and `crop`
  (a key of `server/data/seeds.json`). `subtype` is `when`, `now`, `duration`, `temperature`, `water`, `soil`,
  `general` or `suggest` ("kaunsi fasal / sabzi / phal?": the crops that suit the month in the farmer's district).
  Examples: "bhindi kab boyen?", "tamatar kitne din mein tayyar?", "kapas ke liye kaunsi mitti?", "garmi mein kaunsi
  sabzi lagayen?".
- Sowing groundnut, cumin or wheat still runs the Megh Sabha (`decision`). Other farming questions (seed rate, spacing,
  varieties, fertiliser timing, crop care, animals) get `intent: "answer", subtype: "farm"` from the LLM farm advisor
  when a key is set: general guidance ending with "confirm with your KVK". Pesticide or medicine names and doses,
  prices and insurance stay `handoff`; without a key everything stays `handoff`.
- **`GET /api/accuracy`** has a new `crops` block: the model rates India's official sowing month suitable for 95.4% of
  285 crop-district pairs.
- **`GET /api/crops?district=`** (or `?lat=&lon=`): every crop's sowing fit by month in that district: `irrigated[12]`
  (temperature over the season, 0-1), `rainfed[12]` (also the season's normal rain), `season` (kharif/rabi or null),
  `cycleDays`, `tempOptC`, `tempAbsC`, and for Amreli the sourced `localWindow` of groundnut, cumin and wheat.
- **Data desk → Crops tab** (`web/src/CropDesk.jsx`): a sowing calendar (crops by month), days to harvest, and each
  crop's temperature range against the district's year, for field crops, vegetables, fruit trees and the rest.

## v4.0: the finale (8 Dec)

Branch `finale`. Everything below runs with no keys.

- **Reports from real phones.** `POST /api/report` takes `source: "field"` (a farmer) or `"judge"` (a phone in the hall)
  and `device` (a random id the phone keeps in `localStorage`). Sourced reports are always for today, are limited to
  5 a minute per phone and 120 a minute overall (429), are saved to `server/state/reports.jsonl` (the `reports`
  Docker volume, so they survive a rebuild), and their lat/lon are rounded to 0.01° (about 1 km).
- **`GET /api/reports/real?days=7&source=field`** → `{ days, count, villages, reports[] }`, newest first. Demo and
  simulated reports never appear here.
- **No-rain reports.** "baarish nahi hui", "વરસાદ નથી પડ્યો", "no rain today" now parse as `rainMm: 0, noRain: true`
  with read-back "aaj baarish nahi hui" (they used to come back as unclear). "baarish ruki nahi" is still rain.
- **Beat the Sabha.** `POST /api/vote/open` → a round on the Time Machine's false start (Amreli, 25 June 2015).
  `POST /api/vote { roundId, choice: "sow" | "wait", voter }` (one vote per phone, changeable until the reveal),
  `POST /api/vote/reveal`, `POST /api/vote/close`, `GET /api/vote`. Every change is also sent as the SSE event
  `vote` on `/api/events`. Shape: `{ round: { id, question: { text, place, date, rainMm }, tally: { sow, wait },
  revealed, outcome: { text, dryDays, meghnaad, meghnaadNote, storm } | null, source } }`.
- **`GET /api/raining-now?limit=8`** → districts where it is raining today: every district whose IMD normal for this
  month is ≥ 30 mm, checked against Open-Meteo. `places[]` (`district, state, lat, lon, nowMm, todayMm,
  yesterdayMm, tomorrowMm, normalMm`), and `soon[]` (rain due tomorrow) for a dry day.
- **`GET /api/seed-cost`** → `{ kgPerAcre: 40.5, rsPerAcre: 3040, notes, sources, firstRainHabit }`: groundnut seed per
  acre (ICAR-DGR seed rate) valued at the 2026-27 MSP, with the backtest's seed-loss rate for the first-rain habit.
- **Web.** `#/r` (farmer) and `#/judge` (hall) are phone pages for a rain report; `#/vote` is the Beat the Sabha phone
  page. They load their own small bundle, not the 3D console. `?stage=1` turns on stage mode: a bar at the bottom
  that keeps the focus, so Wispr Flow types the presenter's words into it, and spoken commands run the app
  (`web/src/stage.js` lists them: "show the seed", "beat the Sabha", "reveal the answer", "where is it raining",
  "pick number one", "show the real farmers", "open the time machine", "back to the map", ...).
- **Fixed:** the Referee's folk couplet is an object (`{ text, roman, meaning, poet }`) and the panel rendered it as
  text, which crashed the console whenever a folk saying agreed with the science.
- **Server:** `index.html` is sent with `Cache-Control: no-cache`, so a laptop never shows an old build.

## v4.1: the bottle gauge (9 Dec)

- **Parser:** bottle-gauge readings are rain amounts. Marks on the printed scale are 10 mm apart: "bottle mein 3
  nishaan", "paani teen nishaan tak", "dhai nishaan" (25 mm), "3 marks in the bottle", "water up to mark 2", any script.
  "N cm" counts as rain only when a bottle or gauge is named ("mitti 10 cm geeli" stays soil). Read-back:
  "3 nishaan (30 mm) baarish" / "3 marks (30 mm) of rain". `/api/ask` routes them as `rain_report`.
- **Web:** `#/gauge` is the printable scale with build steps in English and Hindi (print at 100%; a 10 cm check
  bar). Stage mode: a reading spoken into the stage bar is posted as today's report at the chosen place; a bottle
  fills on screen, then the drop lands and the Megh Sabha runs on it.
- **Server:** only reports from real phones (`source`) are saved to disk; the console's own demo calls are not.

## v4.2: the Sabha out loud (9 Dec)

- **Web only, no API change.** `MeghSabha` takes `debate` (stage mode turns it on) and `debateToken` (the stage's
  "let the Sabha argue"). Out loud, each agent card appears as its agent speaks its `line` (brackets and quoted
  sayings left out, about one sentence) in its own browser voice, the Referee names the split on the rain (who sees
  rain, who sees dry days, whose reading wins), then `speech.text` is spoken as before. A "Hear them argue" button
  replays it. `web/src/debate.js` builds the script; `speak(text, lang, { browser: true, variant })` picks the n-th
  installed voice of the language.
- **Fixed:** Chrome drops an utterance spoken right after `speechSynthesis.cancel()`; `speak` now waits a moment
  after a cancel and says a dropped line once more.
- **Server:** the Crowd agent says "1 neighbour", not "1 neighbours".

## v4.3: the side desk (9 Dec)

Beside the rain work, never in its place: questions other farm apps answer, kept honest.

- **Schemes** (`server/data/schemes.json`, every line from its source): PM-KISAN, PM Fasal Bima Yojana, Kisan
  Credit Card, Soil Health Card. `/api/ask` money and insurance questions that name one now get `intent: "answer",
  subtype: "scheme", scheme` instead of a handoff. `GET /api/schemes` lists them.
- **Mandi prices**: price questions ("gehun ka bhav") get `subtype: "mandi"`: today's Agmarknet price for the farmer's
  state, their district first, when `DATA_GOV_API_KEY` is set (free from data.gov.in); without it, where to look
  (agmarknet.gov.in, eNAM, Kisan Call Centre) and no number. `GET /api/mandi?q=&state=&district=&lang=`.
- **Crop doctor**: a disease or pest described in words gets the farm advisor's non-chemical first steps (with the
  LLM key) and `photo: true`. `POST /api/photo { image (base64 JPEG/PNG/WebP, < 5 MB), words?, lang?, crop? }` →
  `{ crop, problem, confidence, signs, steps[], answer, sources }`, 501 without the key. Pesticide names, brands,
  doses and prices are filtered out. Web: `#/doctor` (photo, voice or typed words, Listen), linked from `#/r`.
- Pesticide and dose questions still go to the Kisan Call Centre, unchanged.
