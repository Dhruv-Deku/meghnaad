<div class="cover">

# MEGHNAAD

## Team guide for Round 2

**Scaler × Wispr Flow "India Runs on Voice" hackathon · Team Deku_Developers (Builder #0189)**

*Satellites see clouds. MEGHNAAD hears the rain.*

Prepared 28 Nov 2026 · Round 2 deadline: **Mon 30 Nov, 11:59 pm** · Our target: **submit by Mon 6 pm**

</div>

<div class="tldr">

**Read this page if you read nothing else.**

1. We are building **MEGHNAAD**, a voice-first app where farmers report rain by voice and get spoken advice back: "sow now" or "wait N days".
2. **Dhruv = backend** (`server/`, data, AI agents, Docker, deck). **You = frontend** (`web/`, call screen, voice, map/globe, Megh Sabha panel, demo video).
3. The judges run `docker compose up` **with no API keys**. So everything must work keyless. Browser speech is the default, and paid keys are only upgrades.
4. One repo, two folders. **You only edit `web/`.** Dhruv only edits `server/`. That way we never conflict.
5. You don't need to wait for the backend. Build against the **mock JSON in section 9** from minute one.
6. Your build prompts are ready in **section 12** (F1 to F5). Run them in order, one fresh session each.
7. **Feature freeze: Sun 9 pm.** After that, only bug fixes and the video.

</div>

# 1. The hackathon in one page

**What it is.** Scaler × Wispr Flow, "India Runs on Voice". Teams build voice-first products for India. Our theme is **Livelihoods and small business**: farmers' livelihoods depend on one decision every season, which is *when to sow*.

**Where we are.**

| Round | What | Status |
|---|---|---|
| Round 1 | Idea, prompt and impact answers (written) | **Passed** |
| **Round 2** | **A working voice-first prototype** | **Now. Closes Mon 30 Nov, 11:59 pm** |
| Finale | Live pitch on 13 Dec | Later |

**What Round 2 needs from us (single submission, no second chance):**

| Item | Rules |
|---|---|
| GitHub repo | **Public**. At least 300 lines of our own code. `docker compose up` must work on a fresh clone **with no `.env` and no keys**. Port **3000:3000**. Include `.env.example`. Any feature that needs a key must show "key not set" instead of crashing. |
| Demo video | YouTube, **unlisted**, **3 minutes max**. Not Google Drive or Vimeo. |
| Deck | A PDF, at most 30 pages and 10 MB. The judges read the **text**, so write full sentences. It covers problem/solution, users/market, dependencies (cost, risk, fallback) and launch plan. |
| Live link | Optional bonus. We'll host from Dhruv's PC through Tailscale Funnel. |

**The brief says:** "one core flow that works end to end, not a full product". So a polished, reliable core loop beats ten half-working features. Anything we cut becomes the finale roadmap.

**Hands-free build.** The hackathon is about voice, and we're expected to build using Wispr Flow (speaking prompts instead of typing). **Screen-record a few minutes of yourself speaking prompts with Wispr Flow.** We'll use a clip in the video.

# 2. The idea: MEGHNAAD

**The problem.** Every June, India's farmers bet the whole season on one question: *has the monsoon really arrived?* After the first good rain, crores of farmers sow. If a long dry spell follows, the seed dies in the soil and they pay to sow again, losing money and weeks of the season. This is called a **false start**.

Forecasts are district-level, but rain changes completely within 15 km. Rain gauges sit tens of kilometres apart. Satellites misjudge Indian rainfall. So the farmer guesses, often with old folk sayings.

**The idea.** MEGHNAAD ("the roar of the clouds") turns farmers themselves into **India's densest rain sensor**.

1. After rain, the farmer gives a **missed call**: 1 missed call = light rain, 2 = heavy, 3 = downpour. Works on any keypad phone.
2. MEGHNAAD **calls back** in the farmer's language and asks 3 short questions: how long it rained, how hard, and whether water is standing in the field. The farmer answers naturally: *"aadha ghanta tez hui, mitti ek bitta geeli hai"* ("heavy for half an hour, soil wet one hand-span deep").
3. Speech AI turns those words into **millimetres of rain and a soil-moisture class**, geo-tags it to the **exact village**, and drops a glowing raindrop on a live map.
4. A **Megh Sabha** (council of the clouds) of AI agents debates:
   - **Satellite agent:** what NASA's satellites saw over that spot.
   - **Physics agent:** what 3 global weather models (133 forecast runs) predict for 15 days, plus a soil-water model.
   - **Crowd agent:** what neighbouring farmers reported, and whether this report is trustworthy (it rejects fakes).
   - **Folk agent:** which traditional Ghagh/Bhadli saying matches the conditions.
   - **Referee:** weighs all four and decides.
5. MEGHNAAD speaks one clear answer: *"Ramesh bhai, your soil is wet enough, but there's a 70% chance of a dry week. Wait four days. I'll call you."*

**Why voice comes first.** A farmer on a keypad phone can't type a report or read an app. But every farmer can describe their rain, soil and sky perfectly. That's ground truth no satellite has. **Here voice isn't just the interface, it's the sensor.**

**The rule that makes it honest:** every number is computed in code from real data, with its source. The AI (LLM) only *phrases* sentences. It never invents a number. On screen, every number is clickable and shows its source.

**Year-round, not just June.** It's November now (rabi season). The same agents answer winter questions too: "Kal jeera boun?" (sow cumin tomorrow?), "paani doon?" (irrigate?), "dawa chhidkun?" (spray?), "pala padega?" (frost tonight?). So we have two demo stories:

- **Golden path A (monsoon false start):** replayed from real June data, plus the Time Machine.
- **Golden path B (live, today's real data):** "Kal jeera boun?"

# 3. What we build in Round 2

**The one core flow (must work perfectly):**

> Farmer gives missed calls → MEGHNAAD calls back → farmer answers by voice → MEGHNAAD reads it back → a raindrop lands on the exact village → the Megh Sabha agents appear one by one with sourced numbers → the Referee decides → MEGHNAAD speaks "sow" / "wait N days".

**Must-haves:**

1. **Phone-call screen** in the browser: missed-call buttons 1/2/3, the "MEGHNAAD is calling" ringing state, voice Q&A, live transcript.
2. **Understanding:** speech text becomes a structured report, followed by a read-back ("I heard..., correct?").
3. **Map** with the raindrop landing on the village, plus other farmers' reports.
4. **Megh Sabha panel:** agent cards reveal one by one, every number clickable to its source, and the Referee card last, big.
5. **Spoken answer** in the farmer's language.
6. **Run Demo button:** plays the whole golden path automatically with no mic and no keys (judges love this, and it's our safety net).

**Then, in this order, only after the must-haves work end to end:**

7. **Time Machine:** replay a real past false start (June 2015, Amreli; see section 8).
8. **Thunder counter:** the farmer says "bijli" (lightning) then "garja" (thunder). Distance = seconds × 0.343 km. Under 8 km: "Leave the field now!"
9. **Fake report rejected live:** someone reports "200 mm in 5 minutes", and the Crowd agent flags it.
10. **3D globe** with NASA rain overlay, zooming into the village with a satellite view.
11. Agents speaking in different voices, acoustic rain gauge, folk-vs-AI scoreboard.

**Not now (finale roadmap, mentioned in the deck only):** real phone calls (Exotel/Twilio), Meghdoot family messages, Raag Megh Malhar sonification, crop-insurance evidence PDF.

# 4. Who does what

| | **Dhruv: backend** | **You: frontend** |
|---|---|---|
| Folder | `server/` only | `web/` only |
| Builds | Express server, Docker, API endpoints, Hinglish parser, 5 agents, Time Machine data, Sarvam + LLM adapters, crowd data, folk sayings, crop rules | Call screen, voice layer, map/globe, Megh Sabha panel, Run Demo, Time Machine UI, thunder counter, polish |
| Also owns | Data downloads (done), the deck PDF, fresh-clone Docker test, live link | **The demo video** (record + edit + upload) |
| Build prompts | B1, B2, B3, D1 | **F1, F2, F3, F4, F5** (section 12) |

**Why this split works.** The backend is the heavier part (data, agents, APIs), so Dhruv takes it. Your part is what the judges *see and hear*, which is just as important. A judge decides in the first 30 seconds of the video.

**The handshake between us is the API contract (section 9).** As long as both sides stick to it, we can work in parallel all weekend and plug together at the end.

# 5. Architecture

```
                ONE DOCKER CONTAINER, PORT 3000
+-------------------------------------------------------------+
|  BROWSER  web/ (React+Vite)      SERVER  server/ (Express)   |
|  +-----------------------+       +-------------------------+ |
|  | Call screen           | /api  | Parser (Hinglish rules) | |
|  | Voice: Web Speech API | ----> | Megh Sabha agents:      | |
|  |  (or Sarvam via srv)  |       |  Satellite  Physics     | |
|  | Map / globe MapLibre  | <---- |  Crowd  Folk  Referee   | |
|  | Megh Sabha panel      | JSON  | Cached data (offline)   | |
|  | Time Machine, Thunder |       | Sarvam + LLM adapters   | |
|  +-----------------------+       +------------+------------+ |
+-----------------------------------------------|-------------+
                                                | only if keys
                                                v
              NASA POWER . Open-Meteo . IMD . Sarvam AI . Meta LLM
```

**Key points:**

- **One container.** The Express server serves both the API (`/api/...`) and the built React app (`web/dist`). One port: 3000.
- **The browser never holds API keys.** If Sarvam is enabled, the browser sends audio to *our* server (`/api/stt`), and the server calls Sarvam. Keys live only in the server's `.env`.
- **Everything has a fallback.** No Sarvam key: browser speech. No LLM key: template sentences. No internet: cached data baked into the image.
- **During development** you run the Vite dev server (port 5173) and point `/api` calls to Dhruv's server on 3000 with a Vite proxy, or use the mock JSON until the server is ready.

**Repo layout:**

```
meghnaad/
├── docker-compose.yml   Dockerfile   .env.example   README.md
├── docs/                PLAN, contract, golden path, this guide
├── server/              ← Dhruv
│   ├── index.js         routes/   parser/   agents/
│   ├── data/cache/      all the real data (NASA, IMD, villages...)
│   └── scripts/         data download + analysis scripts
└── web/                 ← YOU
    ├── public/          india-districts.json, amreli-villages.json (ready)
    └── src/             CallScreen, RainMap, MeghSabha, TimeMachine,
                         Thunder, voice.js, api.js, mock/
```

# 6. The tech stack, and what each piece is for

| Tech | Its job in MEGHNAAD | Without a key |
|---|---|---|
| **React 19 + Vite** | The frontend app: every screen | (no key needed) |
| **MapLibre GL JS v5** | Map **and** 3D globe (built-in `projection: globe`). Raindrops, village outlines, NASA overlay. | (no key needed) |
| **Motion** (formerly Framer Motion) | Smooth animations: raindrops falling, agent cards appearing | (no key needed) |
| **Web Speech API** (`SpeechRecognition`) | The **ears** by default. Works in **Chrome and Edge only**, so say "use Chrome" in the README. | Default |
| **`speechSynthesis`** | The **voice** by default. Pick a `hi-IN` voice. | Default |
| **Web Audio API** | Acoustic rain gauge (loudness of rain → intensity) and thunder timer | (no key needed) |
| **EventSource (SSE)** | Live updates: agent cards streaming in, judges' phone reports landing live | (no key needed) |
| **Sarvam STT (Saaras v3)** | Much better ears for mixed Hindi-Gujarati-English speech. 22 Indian languages. | Falls back to Web Speech |
| **Sarvam TTS (Bulbul)** | Natural Indian voices. Each agent can have its own voice. | Falls back to `speechSynthesis` |
| **Sarvam language detection** | Hears the first answer and switches the call language automatically | Uses the farmer's saved language |
| **Meta Model API** (LLM) | Rewrites the agents' numbers into natural sentences, and parses messy speech the rules can't handle. **Never produces numbers.** | Template sentences + rule parser |
| **Node 24 + Express 5** | The backend server | (no key needed) |
| **NASA POWER / Open-Meteo / IMD** | All weather and rain data (section 8) | (no key needed) |
| **Docker** | One command runs everything on any computer. Required by the rules. | (no key needed) |
| **Tailscale Funnel** | Public HTTPS live link from Dhruv's PC (HTTPS is required for mic access on phones) | (no key needed) |

**Cost of everything: ₹0.** Sarvam gave 100 free credits (₹100). One full demo call costs about ₹1 to ₹3, so the server caches fixed voice lines and has a daily limit. Judges run it with no keys, so judging costs nothing.

**One-line summary:** Sarvam = ears and voice. Meta = brain for language. NASA, Open-Meteo and IMD = eyes on the sky. Our code = the judge and every number. React and MapLibre = what judges see. Docker = runs anywhere in one command.

# 7. How one call works, step by step

| Step | What happens | Who builds it |
|---|---|---|
| 1 | Farmer taps **2 missed calls**. The frontend sends `POST /api/report { missedCalls: 2 }` immediately. A provisional raindrop appears. | You (button) + Dhruv (endpoint) |
| 2 | Screen shows **"MEGHNAAD is calling..."** with a ring animation. Farmer taps "answer". | You |
| 3 | MEGHNAAD speaks question 1 with `speechSynthesis`: *"Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Baarish kitni der hui?"* | You |
| 4 | Mic listens (max **15 seconds**). Live transcript appears with speaker and language tags. | You |
| 5 | Questions 2 and 3: how hard, and is water standing / how wet is the soil. | You |
| 6 | All answers go to `POST /api/report { text, lang }`. The server's parser returns structured data + `readBack` text + maybe a `clarify` question. | Dhruv |
| 7 | MEGHNAAD speaks the read-back: *"Maine suna: aadha ghanta tez baarish, mitti ek bitta geeli. Sahi hai?"* Farmer says "haan" (yes) or "nahi" (no). If no, ask only the wrong part again. | You (flow) + Dhruv (text) |
| 8 | If speech fails twice: show **big keypad buttons** 1/2/3 instead. Never get stuck. | You |
| 9 | The raindrop lands **on the exact village** and the village outline glows. | You |
| 10 | Frontend calls `POST /api/sabha`. Agent cards appear one by one (700 ms apart), each with clickable number chips. | Dhruv (agents) + You (panel) |
| 11 | The Referee card appears last, big: **"WAIT 4 DAYS"** in amber or **"SOW"** in green, plus the dry-spell risk %. | You |
| 12 | MEGHNAAD speaks the final advice (`speech.text`). | You |

**The parser's local units** (so you understand the read-back): *bitta* (hand-span) ≈ 20 cm of wet soil; *takhna* (ankle-deep water); *halki* (light) ≈ 5 mm/hr, *tez* (heavy) ≈ 30 mm/hr, *moosladhaar* (downpour) ≈ 60 mm/hr; *aadha ghanta* = 30 min. Rain mm = duration × intensity rate.

# 8. The data we already have (all real, all free)

Dhruv downloaded and processed about **10.6 GB of raw data** overnight. Only small processed files (about 10 MB) go into the app. Everything works offline.

| File (in the repo) | What's inside | Used by |
|---|---|---|
| `server/data/cache/nasa-power-amreli.json` | NASA satellite rain for Amreli, daily since 2015 (GPM IMERG + MERRA-2) | Satellite agent |
| `ensemble-amreli.json` | 15-day forecast from **133 runs** of 3 global models (ECMWF, ECMWF's AI model AIFS, NOAA GFS) | Physics agent |
| `forecast-amreli.json` | Evaporation, soil moisture, min/max temperature | Physics agent (soil model, frost) |
| `era5-amreli.json` | Daily weather history 2010 to Nov 2026 | Time Machine |
| `imd-amreli.json`, `imd-districts.json` | **125 years** of India Meteorological Department rainfall, analysed for false starts in all 696 districts | Time Machine, deck |
| `soil-amreli.json` | Real soil (clay/sand %, water capacity) for 13 villages | Physics agent |
| `gujarat-villages.json` | **All 18,797 villages in Gujarat** with coordinates (Census 2001 codes) | Village matching |
| `india-grid.json` | 283 points across India with a 16-day forecast each | Globe |
| `ndvi-amreli.json` | NASA MODIS greenness every 16 days, 2000 to 2025 (did crops actually grow?) | Time Machine proof |
| **`web/public/amreli-villages.json`** | **627 Amreli village boundary outlines** (for you: light up the exact village) | **Your map** |
| **`web/public/india-districts.json`** | **735 district outlines** (5 MB: load once when the globe opens) | **Your globe** |

**Headline findings for the deck and video:**

- **In Amreli, about 1 monsoon in 3 starts falsely** (a 15+ day dry spell right after the sowing rain). That's **34% of the last 30 years, nearly 4× India's median of 9%** (IMD gridded rainfall, 1996 to 2025).
- **June 2015, Amreli (our Time Machine story):** 23 to 25 June brought a huge rain (IMD gauges: 123 mm in one day, NASA satellite: 130 mm). Then **27 straight dry days**. All three independent sources agree. *(We still need to confirm the news coverage before putting the flood angle in the deck.)*
- **Satellites disagree:** on 16 Jun 2025, two NASA products said 193.6 mm vs 76.4 mm for the same spot. That's why farmer ground truth matters.
- **Village precision:** satellites and IMD see a ~27 km box; weather models see 9 to 25 km. **MEGHNAAD sees the village**, because the farmer *is* the sensor.

# 9. The API contract (our handshake)

**Build your frontend against these exact shapes.** Until Dhruv's server is running, put these examples in `web/src/mock/` and have `api.js` fall back to them if the server doesn't answer.

**`GET /api/config`**: which optional features are enabled.

```json
{ "sarvam": false, "llm": false }
```

**`POST /api/report`**: request `{ "farmerId": "ramesh", "text": "aadha ghanta tez hui, mitti ek bitta geeli", "missedCalls": 2, "lang": "hi-IN" }` (send `text` and/or `missedCalls`). Response:

```json
{
  "report": {
    "durationMin": 30, "intensity": "heavy", "rainMm": 15,
    "soilClass": "wet_20cm", "waterlogging": false,
    "confidence": 0.82, "original": "aadha ghanta tez hui, mitti ek bitta geeli",
    "village": "Chital", "lat": 21.7402, "lon": 71.2268
  },
  "readBack": "Maine suna: aadha ghanta tez baarish, mitti ek bitta geeli. Sahi hai?",
  "clarify": null
}
```

If something is missing, `clarify` holds a short question to speak, e.g. *"Ek ghante se kam ya zyada?"* ("Less or more than an hour?").

**`POST /api/sabha`**: request `{ "farmerId": "ramesh", "crop": "groundnut", "question": "sow" }`. `question` is one of `sow | irrigate | spray | frost | harvest`. Response:

```json
{
  "agents": [
    { "name": "Satellite", "verdict": "rain_confirmed",
      "line": "NASA's satellite saw about 18 mm over Chital in the last day.",
      "numbers": [ { "label": "Satellite rain", "value": 18, "unit": "mm",
                     "source": "NASA GPM IMERG via NASA POWER" } ] },
    { "name": "Physics", "verdict": "dry_spell_likely",
      "line": "Soil is ready, but 70% of 133 forecast runs show a 10-day dry spell.",
      "numbers": [ { "label": "Dry-spell risk", "value": 70, "unit": "%",
                     "source": "Open-Meteo Ensemble (ECMWF IFS, AIFS, GFS)" } ] },
    { "name": "Crowd", "verdict": "trusted",
      "line": "6 neighbours within 10 km reported about 25 mm. Report trusted.",
      "numbers": [ { "label": "Neighbour median", "value": 25, "unit": "mm",
                     "source": "MEGHNAAD farmer reports (demo data)" } ] },
    { "name": "Folk", "verdict": "agrees_wait", "line": "…", "numbers": [] }
  ],
  "referee": { "advice": "wait", "waitDays": 4, "dryRiskPct": 70, "couplet": null },
  "speech": { "text": "Ramesh bhai, mitti mein nami hai, par agle hafte sookha ho sakta hai. Chaar din ruko, main khud call karunga.", "lang": "hi-IN" }
}
```

`referee.advice` can be `sow | wait | irrigate | skip_irrigation | spray | dont_spray | protect_frost | harvest_now`. Show green for "go" advice, amber for "wait/don't".

**`GET /api/reports`**: other farmers' reports for the map.

```json
[ { "id": "r1", "lat": 21.74, "lon": 71.23, "village": "Chital",
    "rainMm": 22, "ts": "2026-06-16T08:10:00Z", "trust": 0.9, "simulated": true } ]
```

**`GET /api/timemachine`**: the replay of a real false start.

```json
{ "place": "Amreli", "year": 2015,
  "days": [ { "date": "2015-06-24", "rainMm": 123, "soil": 0.92, "advice": "sow?" },
            { "date": "2015-06-26", "rainMm": 0, "soil": 0.80, "advice": "wait" } ],
  "falseStart": { "sowDate": "2015-06-25", "dryDays": 27 } }
```

**`POST /api/stt`, `POST /api/tts`**: Sarvam proxies. When no key is set they return **HTTP 501** `{ "error": "key not set" }`. Your `voice.js` checks `/api/config` first and only uses them when `sarvam: true`.

**The demo farmer:** `{ id: "ramesh", name: "Ramesh", village: "Chital" (Amreli district), lat: 21.7402, lon: 71.2268, crop: "groundnut", lang: "hi-IN" }`.

**Coming later (Dhruv):** `GET /api/india` (globe grid), `GET /api/villages?q=` (village search), `GET /api/events` (SSE live stream). Don't block on these.

# 10. Frontend screens, in detail

**Layout (desktop):** call screen on the left, map in the centre, Megh Sabha panel on the right. **On mobile:** stacked vertically. **Style:** dark, warm and high-contrast. Think night sky with monsoon blue raindrops and amber/green verdicts. **Big readable text**: farmers and judges both need to read it at a glance.

**A. Call screen (`CallScreen.jsx`)**

- A phone frame. Top: farmer name and village, language selector (`hi-IN`, `gu-IN`, `en-IN`; add `mr-IN`, `te-IN`, `kn-IN` if easy).
- Missed-call buttons **1 / 2 / 3** labelled light / heavy / downpour. Tap → `POST /api/report` immediately.
- Ringing state: "MEGHNAAD is calling..." with a pulse animation and answer button.
- Conversation: chat bubbles (MEGHNAAD vs farmer), each with a language tag. Live interim transcript while listening.
- Mic button with a clear listening animation and a **15-second cap**.
- Fallback: after 2 failed recognitions, big **keypad 1/2/3** buttons.
- Silence: after 8 seconds, repeat the question once, then end politely and keep the missed-call report.

**B. Map (`RainMap.jsx`)**

- MapLibre with a dark style (`https://tiles.openfreemap.org/styles/dark`), centred on Saurashtra.
- Raindrops from `GET /api/reports`: glowing blue circles sized by `rainMm`. Mark `simulated` ones subtly.
- The new report **falls in from above** and lands on the village. Load `/amreli-villages.json` and highlight the matching village outline (match by name).
- Later (stretch): globe projection + NASA IMERG rain overlay, then fly to Amreli and switch to the satellite layer. Exact tile URLs are in section 11.

**C. Megh Sabha panel (`MeghSabha.jsx`)**

- After a report is confirmed, call `POST /api/sabha`.
- Reveal agent cards one by one, **700 ms apart**: icon, name, verdict, one-line text.
- Every number is a **chip**. Clicking it shows a small popover with the source. This is how we prove "every number traced to its source".
- Referee card last and bigger: **"SOW"** green or **"WAIT N DAYS"** amber, plus dry-spell risk %. If there's a `couplet`, show it in italics.
- Then speak `speech.text`.

**D. Run Demo (`RunDemo`)**

- One button plays the whole golden path automatically: pre-written farmer lines (no mic), real API calls, on-screen captions.
- If the API fails, use the bundled mock JSON. **This must never fail.** It's our safety net in the video and for judges.

**E. Time Machine (`TimeMachine.jsx`)**

- A day slider over `GET /api/timemachine`: rain bar chart, soil-moisture line, and a "sowed here → seed died" marker.
- On the false-start day: "MEGHNAAD would have said: **WAIT**".

**F. Thunder (`Thunder.jsx`)**

- Farmer says "bijli" (start) and "garja" (stop), or taps twice.
- Distance = seconds × 0.343 km. Under 8 km: speak a warning in Hindi and flash red.

**G. Little things that win points**

- "Key not set" badges (from `/api/config`) so judges see the keyless design is deliberate.
- Loading states and friendly error toasts. Nothing ever shows a blank screen.
- Credit the map data on screen: "© OpenStreetMap contributors", and "Sentinel-2 cloudless by EOX" if you use satellite tiles.

# 11. Voice and maps: practical notes

**Web Speech API facts:**

- `SpeechRecognition` works in **Chrome and Edge**, not Firefox. Use `window.SpeechRecognition || window.webkitSpeechRecognition`.
- **Mic access needs HTTPS or `localhost`.** `http://localhost:5173` is fine for development. Phones need the HTTPS live link.
- Set `recognition.lang = 'hi-IN'` (or `gu-IN`, etc.), `interimResults = true` for the live transcript, and stop after 15 s.
- `speechSynthesis.getVoices()` loads asynchronously. Wait for the `voiceschanged` event, then pick a `hi-IN` voice, falling back to `en-IN`.
- Chrome sometimes stops long utterances. Keep each spoken line short (one or two sentences), which is better for farmers anyway.
- Put all voice code in **`src/voice.js`** with one simple interface: `speak(text, lang)` and `listen(lang) → Promise<text>`. Inside, use Sarvam (through our server) when `/api/config` says `sarvam: true`, otherwise the browser.

**Map sources (all tested 28 Nov, no keys):**

| Layer | URL |
|---|---|
| Dark base map | `https://tiles.openfreemap.org/styles/dark` |
| Satellite (zoom into a village) | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg` |
| 3D terrain | `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` (encoding `terrarium`) |
| NASA rain overlay (max zoom 6) | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/{YYYY-MM-DD}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png` |
| Daily cloud photo | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/{YYYY-MM-DD}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg` |
| Live radar | `https://api.rainviewer.com/public/weather-maps.json` (gives tile paths) |

**No Google Maps.** It needs a credit card, and its terms require Google's own map for its location results. Everything above is free and keyless.

**Super-op demo moment (stretch):** spin the dark globe with NASA's rain overlay, fly smoothly to Amreli, switch to the satellite view, and Chital's village outline glows as Ramesh's raindrop lands.

# 12. Your build prompts (copy, paste or speak them)

**How to run each prompt:**

1. Open a terminal **inside the repo folder** and start a **fresh** session. One session per prompt keeps it fast.
2. Paste or speak the prompt (use Wispr Flow for the hands-free build).
3. Test in Chrome yourself and paste exact errors back. Commit when it works.

**F1: call screen + voice (start here, today)**

> Read docs/TEAM-GUIDE.md sections 7, 9, 10 and 11. Only edit web/. Create a Vite + React app in web/ if it doesn't exist, with a dev proxy sending /api to http://localhost:3000. Create web/src/mock/ with the example JSON from section 9, and an api.js that calls the real API and falls back to the mocks if the server doesn't answer within 3 seconds. Build the phone-call screen: a phone frame with missed-call buttons 1/2/3 (light/heavy/downpour) that POST /api/report immediately, then a ringing "MEGHNAAD is calling" state, then a conversation that asks 3 questions with speechSynthesis (hi-IN voice, en-IN fallback), listens with the Web Speech API (language selectable hi-IN / gu-IN / en-IN), shows a live transcript with speaker and language tags, sends the answers to /api/report, speaks the readBack, and accepts "haan/yes" or "nahi/no" to correct only the wrong part. If recognition fails twice, show big keypad buttons 1/2/3. Put all voice code in src/voice.js with speak(text, lang) and listen(lang); use a Sarvam path through /api/stt and /api/tts only when /api/config says sarvam:true. Cap each listen at 15 seconds. Dark, warm, high-contrast design with big text, mobile-friendly.

**F2: map + Megh Sabha panel**

> Read docs/TEAM-GUIDE.md sections 9, 10 and 11. Only edit web/. Add a RainMap with MapLibre GL JS v5 using the dark style https://tiles.openfreemap.org/styles/dark, centred on Saurashtra (21.6N, 71.2E). Plot GET /api/reports as glowing blue raindrops sized by rainMm, with the new report animating in from above and landing on its village; load /amreli-villages.json and highlight the outline of the matching village. Add a MeghSabha panel that calls POST /api/sabha after a report is confirmed and reveals the agent cards one by one, 700 ms apart, with icon, verdict and line. Every number is a chip, and clicking it shows its source in a popover. The Referee card appears last, larger, with "SOW" in green or "WAIT N DAYS" in amber and the dry-spell risk %, then speaks speech.text. Layout: call screen left, map centre, Sabha right; stacked on mobile. Show OpenStreetMap attribution.

**F3: Run Demo**

> Read docs/TEAM-GUIDE.md section 13 (golden path). Only edit web/. Add a Run Demo button that plays golden path A fully automatically: pre-written farmer lines (no mic needed) sent through the real API, MEGHNAAD's lines spoken with speechSynthesis, on-screen captions for every line, the raindrop landing, the Sabha revealing, and the final advice spoken. If any API call fails, fall back to the bundled mock JSON so the demo never breaks. Add a small "Demo mode" badge while it runs.

**F4: Time Machine + thunder**

> Read docs/TEAM-GUIDE.md sections 9 and 10. Only edit web/. Add a Time Machine view: a day slider over GET /api/timemachine with a rain bar chart, a soil-moisture line and a "sowed here → seed died" marker; on the false-start day show "MEGHNAAD would have said: WAIT". Add a Thunder button: the farmer says "bijli" to start and "garja" to stop (or taps twice); distance = seconds × 0.343 km; under 8 km speak a Hindi warning ("Turant khet se niklo!") and flash the screen red.

**F5: polish (Sunday afternoon)**

> Only edit web/. Polish pass: loading states everywhere, friendly error toasts, "key not set" badges driven by /api/config, larger readable type, check the Hindi voice is selected correctly, and fix the mobile layout. Don't add new features.

**Stretch prompts (only when everything above works):**

- **Globe:** "Switch the map to MapLibre globe projection on load, add the NASA GIBS IMERG rain overlay for the replay date and the district outlines from /india-districts.json, then fly to Amreli when a report arrives and switch to the EOX satellite layer at high zoom."
- **Agents speak:** "Give each Megh Sabha agent its own speechSynthesis voice settings (pitch and rate) and have each speak its line as its card appears, then the Referee speaks last."
- **Acoustic rain gauge:** "Add a 'hold phone to the rain' button: Web Audio AnalyserNode measures energy in the 1 to 10 kHz band for 10 seconds and shows a live meter with an approximate mm/hr."

# 13. The golden paths (the scripts we demo)

**Golden path A: monsoon false start (Run Demo + video)**

1. Ramesh gives **2 missed calls** (heavy rain). A raindrop appears on the map.
2. MEGHNAAD calls: *"Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Baarish kitni der hui?"*
3. Ramesh: *"Aadha ghanta tez hui, phir halki."*
4. MEGHNAAD: *"Khet mein paani ruka? Mitti kitni geeli hai?"*
5. Ramesh: *"Paani nahi ruka, mitti ek bitta geeli hai."*
6. MEGHNAAD: *"Maine suna: aadha ghanta tez baarish, mitti ek bitta geeli. Sahi hai?"* Ramesh: *"Haan."*
7. Megh Sabha: Satellite says ~18 mm; Crowd says neighbours report ~25 mm (trust high); Physics says the soil is ready but there's a 70% chance of a 10-day dry spell; Folk quotes a saying if one matches. Referee: **WAIT 4 DAYS**.
8. MEGHNAAD: *"Ramesh bhai, mitti mein nami hai, par agle hafte sookha ho sakta hai. Chaar din ruko, main khud call karunga."*
9. Cut to the Time Machine: *"In June 2015, farmers here sowed after 123 mm of rain. Twenty-seven dry days followed. MEGHNAAD would have said: wait."*

**Golden path B: live rabi question (today's real data)**

Ramesh asks: *"Kal jeera boun?"* (Should I sow cumin tomorrow?) The Physics agent checks the temperature window and 15-day rain and humidity risk. Right now (late November) all 133 forecast runs show 0 mm and nights are 16 to 21 °C, so the honest answer is likely: *"Haan, bo do. Baarish nahi aa rahi, sinchai karte rehna."* ("Yes, sow. No rain coming, keep irrigating.")

The live call is in **Hindi**, because browser recognition is most reliable for `hi-IN`. Gujarati stays in the language selector.

# 14. Setting up your laptop (30 minutes)

**Install:**

1. **Chrome** (for Web Speech).
2. **Node.js 24 LTS** from nodejs.org (22 also works). Check with `node -v`.
3. **Git** from git-scm.com. Then set your name: `git config --global user.name "Your Name"` and use your GitHub no-reply email so your real email stays private.
4. **Wispr Flow** for speaking prompts.
5. **Docker Desktop** is optional for you. Dhruv runs the Docker tests.

**Get the code:**

1. Accept the GitHub invite to `Dhruv-Deku/meghnaad` (Dhruv will send it).
2. `git clone https://github.com/Dhruv-Deku/meghnaad.git` and `cd meghnaad`.
3. Run your first prompt (F1). It creates the Vite app in `web/`.
4. Dev: `cd web && npm install && npm run dev`, then open `http://localhost:5173` in Chrome.
5. When Dhruv's server is ready: in another terminal, `cd server && npm install && npm start` (port 3000). Your Vite proxy forwards `/api` to it.

**No `.env` needed on your side.** You never need the API keys. If you want to test Sarvam voices, Dhruv's server handles it.

# 15. Git workflow and team rules

1. **Only touch `web/`.** If you need a backend change, tell Dhruv. Don't edit `server/`.
2. **Before every push:** `git pull --rebase`, then `git push`. Small commits, often. The commit history shows the judges we built it during the hackathon.
3. **Commit messages in plain English:** "Call screen: keypad fallback after 2 failures".
4. **Never commit secrets.** No keys in code, ever, and never in the browser bundle. `.env` is git-ignored.
5. **Fresh session per prompt**, opened inside the repo. Point each prompt at files ("Read docs/TEAM-GUIDE.md section 10") instead of re-explaining.
6. **You test in Chrome yourself** and paste exact errors back. Don't loop on screenshots.
7. **Keyless first.** If a feature only works with a key, it's not done.
8. **If one of us gets stuck or runs out of time**, the other takes over that folder. The split makes handoff clean.

# 16. Timeline (updated: we start Saturday afternoon)

| When | Dhruv (backend) | You (frontend) |
|---|---|---|
| **Sat 1 to 3 pm** | Create GitHub repo, B1: server + Docker + mock endpoints + parser | Set up laptop (section 14), read this guide, run **F1** with mocks |
| **Sat 3 to 7 pm** | Push B1. Start **B2** (the 5 agents, real data) | Finish F1, push. Start **F2** (map + Sabha panel) |
| **Sat 7 to 8 pm** | Dinner. Folk sayings research (real sources). | Dinner |
| **Sat 8 to 11 pm** | Finish B2. Fresh-clone `docker compose up` test with no `.env` | Finish F2. Connect to the real API. |
| **Sat 11 pm milestone** | **The full loop runs keyless, end to end.** Push. | Screen-record one rough run (insurance). |
| **Sun 9 am to 1 pm** | **B3:** Time Machine endpoint (2015 data ready), Sarvam + LLM adapters, crop rules | **F3** Run Demo, **F4** Time Machine + thunder |
| **Sun 2 to 6 pm** | Fake-report rejection, `/api/india`, SSE. **Deck draft (D1).** | **F5** polish. Stretch: globe, agents speaking. |
| **Sun 6 to 9 pm** | Fresh-clone test again, README, check no keys in git history | **Record the backup video** of the full golden path |
| **Sun 9 pm** | **FEATURE FREEZE.** Bugs only after this. | **FEATURE FREEZE** |
| **Mon morning** | Deck final + PDF. Live link. | **Final video**: edit, upload unlisted to YouTube |
| **Mon by 6 pm** | **SUBMIT.** Then watch email: if it bounces back to draft, fix and resubmit before 11:59 pm. | Watch the video once more in incognito |

# 17. The demo video (3 minutes max, you own it)

| Time | Shot |
|---|---|
| 0:00 to 0:20 | **The problem:** false start, seed dies, re-sowing. The 34% Amreli stat. Title line: "Satellites see clouds. MEGHNAAD hears the rain." |
| 0:20 to 1:30 | **Live golden path, real voice:** missed calls → MEGHNAAD calls → Ramesh answers in Hinglish → read-back → raindrop lands on Chital. |
| 1:30 to 2:10 | **Megh Sabha:** agents appear, satellite vs crowd disagree, the Referee decides, click a number to show its source → spoken "wait 4 days". |
| 2:10 to 2:40 | **Time Machine** on June 2015 ("MEGHNAAD would have said wait") + thunder warning. |
| 2:40 to 3:00 | Works with **no keys**, keypad fallback, live rabi question, finale roadmap, team. A few seconds of the hands-free Wispr Flow build. |

**Tips:**

- **Real voice on screen**, not narration over slides. Show one fallback moment (noise → keypad) so judges see it's robust.
- Record in a quiet room; use OBS or the Windows Game Bar (Win + G). 1080p is plenty.
- Keep the file small: export at 1080p, then upload to YouTube as **Unlisted**. Check the duration is **under 3:00** (2:50 is safe).
- Record the **backup video Sunday evening** before anything can break.

# 18. Submission checklist

- [ ] Repo is **public**, with at least 300 lines of our own code (we already have about 450 in data scripts alone)
- [ ] `docker compose up` on a **fresh clone with no `.env`** shows the main screen on `http://localhost:3000`
- [ ] `.env.example` with placeholders only, and **no real keys anywhere in the git history**
- [ ] Features needing a key show "key not set" and don't crash
- [ ] README: what it is, how to run it, "use Chrome", the keyless design, data credits
- [ ] YouTube video **unlisted**, **under 3:00**
- [ ] Deck PDF: at most 30 pages and 10 MB, full sentences, every stat sourced
- [ ] Live link (bonus) works on a phone over HTTPS
- [ ] Screen recording of the hands-free Wispr Flow build exists

# 19. Glossary

| Term | Meaning |
|---|---|
| **False start** | The first good rain tempts sowing, then a long dry spell kills the seed. Our definition: at least 20 mm in 3 days, then 10+ days under 2.5 mm/day within 20 days ("severe" = 15+ dry days). |
| **Kharif / Rabi / Zaid** | Monsoon season (Jun to Oct: groundnut, cotton) / winter season (Nov to Mar: wheat, jeera, chana) / summer season (Mar to Jun: moong, til). |
| **Megh Sabha** | "Council of the clouds": our 5 AI agents. |
| **IMERG** | NASA's satellite rainfall product (from the GPM mission). |
| **Ensemble** | Running a weather model many times with tiny changes. If 70 of 100 runs show a dry week, the dry-spell risk is about 70%. |
| **AIFS** | ECMWF's AI weather model, the "AI" in our AI-vs-folk scoreboard. |
| **ERA5** | A reconstruction of past weather by ECMWF, used for history. |
| **IMD gridded data** | India Meteorological Department's daily rainfall from thousands of rain gauges, on a 0.25° (~27 km) grid, 1901 to 2025. |
| **NDVI** | A satellite greenness index. Fields that greened late show a failed sowing. |
| **Bucket model** | A simple soil-water model: rain fills the "bucket", evaporation drains it. |
| **Ghagh / Bhadli** | Traditional folk weather poets (Hindi belt / Gujarat). Their sayings are still widely trusted. |
| **Bitta / takhna** | Hand-span (≈ 20 cm of wet soil) / ankle (water depth). Local units the parser understands. |
| **Missed call** | Calling and hanging up before it's answered. Free on any phone. 1/2/3 calls = light/heavy/downpour. |
| **STT / TTS** | Speech-to-text / text-to-speech. |
| **SSE** | Server-Sent Events: the server pushes live updates to the browser. |
| **Funnel** | Tailscale feature that gives Dhruv's PC a public HTTPS address for the live link. |

# 20. FAQ and troubleshooting

**The mic doesn't work.** Use Chrome, open the site on `localhost` or HTTPS, and allow mic permission (lock icon in the address bar). On phones, only the HTTPS live link works.

**The Hindi voice sounds English.** `getVoices()` was empty when you spoke. Wait for the `voiceschanged` event, then choose a voice whose `lang` starts with `hi`. Windows may need the Hindi voice installed (Settings → Time & language → Speech).

**Recognition stops early or returns nothing.** It's normal for Web Speech to time out. That's why we cap at 15 s, retry once, then show the keypad.

**`/api` calls fail during development.** Dhruv's server isn't running, or the Vite proxy is missing. Your `api.js` should fall back to the mocks, so the UI still works.

**The map is blank.** Check the browser console. Usually a typo in the style URL, or the map container has no height (give it an explicit height in CSS).

**The district file is slow.** It's 5 MB. Load it once, only when the globe opens, never on every render.

**Can I add a new npm package?** Yes, inside `web/` only. Keep it light; everything must build inside Docker.

**Can I change the API shape?** Not alone. Agree with Dhruv first, then both update `docs/contract.md`.

**What if one of us runs out of time?** Tell Dhruv immediately. He can take over `web/` because the folders are separate.

**Who do I ask?** Dhruv, for anything backend, data or API. Decide UI details yourself. You own the look and feel.
