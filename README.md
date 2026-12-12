# MEGHNAAD: farmers are the rain sensor

*Satellites see clouds. MEGHNAAD hears the rain.*

MEGHNAAD is a voice-first monsoon assistant for small farmers. A farmer simply talks to it, by voice or
text, in Hindi, Gujarati, English or 20 other Indian languages, in their own words: *"do ghante moosladhaar hui, khet bhar gaya"*,
*"kal baarish hogi?"*, *"ole gire"*, *"moongfali boun?"*. MEGHNAAD turns rain reports into millimetres
on the exact village, a council of agents (the **Megh Sabha**) weighs satellite, forecast, neighbour and
folk evidence, and MEGHNAAD speaks one clear answer back: **sow now** or **wait N days**. It also answers
questions about 121 crops and, with an LLM key, other farming questions as general guidance to confirm with the
KVK. Pesticide and medicine doses, prices and insurance go to the right government helpline.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (Round 2) by team Deku_Developers.


## Screenshots

| | |
|---|---|
| ![Story page](docs/images/story.jpg) Story page | ![Chat](docs/images/chat.jpg) The farmer just talks; MEGHNAAD asks only what is missing |
| ![Read-back](docs/images/read-back.jpg) The rain lands on his village; read-back before saving | ![Megh Sabha](docs/images/megh-sabha.jpg) Megh Sabha: the Referee says SOW, with the dry-spell history |
| ![Time Machine](docs/images/time-machine.jpg) Time Machine: what really happened in June 2015 | ![Languages](docs/images/languages.jpg) Gujarati and Tamil in the same chat (23 languages) |
| ![Crops](docs/images/crops.jpg) Data desk: when to sow each of 121 crops, by month | ![Data sources](docs/images/data-sources.jpg) Every dataset and its source |
| ![Backtest](docs/images/backtest.jpg) 30-year sowing backtest, 194 places | ![Stress test](docs/images/stress-test.jpg) 54,954 generated farmer sentences |

## Run it

```bash
git clone https://github.com/Dhruv-Deku/meghnaad.git
cd meghnaad
docker compose up --build
```

Open **http://localhost:3000 in Chrome or Edge** (browser speech recognition needs Chromium).

**No `.env` and no API keys are needed.** Without keys, MEGHNAAD uses the browser's own speech
recognition and voice, the rule-based Hindi / Gujarati / English understanding, and open data cached in
the image, so the demo also works offline. Keys only upgrade the voice and the wording:

| Optional key | What it upgrades | Without it |
|---|---|---|
| `SARVAM_API_KEY` | Sarvam speech-to-text and Indian voices | Browser Web Speech API |
| `LLM_API_KEY` | Sentences the word rules can't place; warmer wording of the agents' lines; without Sarvam, translation for the 8 other spoken languages (slower: about 10-20 s an answer) | Helpline answer; template sentences; Hindi, Gujarati and English only |
| `PHONE_BRIDGE_KEY` | Keypad phones: missed calls and SMS through an Android bridge phone ([docs/PHONE-BRIDGE.md](docs/PHONE-BRIDGE.md)) | Bridge off |
| `EXOTEL_HOOK_KEY`, `PUBLIC_URL`, `PHONE_LINE_NUMBER` | Keypad phones on a real phone line: call and talk to MEGHNAAD live (Exotel Voicebot, [docs/PHONE-LINE.md](docs/PHONE-LINE.md)) | Line off |
| `SARVAM_API_KEY_BACKUP`, `SARVAM_API_KEYS` | More Sarvam keys, used in turn when one is out of credit | One key |

To use keys: `cp .env.example .env`, fill in what you have, and run `docker compose up` again.
Features that need a missing key answer `501 {"error":"key not set"}` instead of failing. Sarvam and the
LLM each have a daily call limit (`SARVAM_DAILY_LIMIT`, `LLM_DAILY_LIMIT`) so a public link can't run up a bill.

## How it works

1. **Talk:** the phone in the console is a plain chat. Type, or tap the mic and speak, anything at all.
2. **Sort:** every sentence is sorted by word rules (instant, no key) into a rain report, a sow / irrigate /
   spray / frost / harvest question, a weather question (rain, wind, temperature, usual monsoon start, rain
   that already fell), damage (hail, flood, storm, lightning, insects, disease), or something else. Places
   ("Rajkot mein") and follow-ups ("aur kal?") are understood. Only what the rules can't place goes to the LLM,
   which may answer only from MEGHNAAD's own facts; an answer with an unchecked number is refused.
3. **Understand rain:** local units (*bitta* ≈ 20 cm of wet soil, *tez* ≈ 30 mm/hr, *moosladhaar* ≈ 60 mm/hr,
   "2 inch", "5 baje se 7 baje tak") become a structured report; MEGHNAAD asks only what is missing and reads it back.
4. **Debate:** the Megh Sabha (Satellite, Physics, Crowd, Folk, Referee) computes every number in code, with its source.
5. **Answer:** one spoken sentence in the farmer's language. Hail and flood answers give the crop-insurance
   rule (report on 14447 within 72 hours); pesticides, fertiliser and prices go to the Kisan Call Centre (1800-180-1551).

How accurate is it? `GET /api/accuracy` and `docs/CONTRACT.md` (v3.3) give the measured numbers, including
where MEGHNAAD helps only a little.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/config` | Which optional keys are set, daily quotas, demo scenarios |
| `POST /api/ask` | `{ farmerId, text, lang, date?, context? }` → what the sentence is and MEGHNAAD's spoken answer; pass back `context` for follow-ups |
| `POST /api/report` | `{ farmerId, text?, lang, date? }` → structured rain report, read-back, clarifying question |
| `GET /api/reports` | Farmer reports for the map (demo reports are flagged `simulated: true`) |
| `POST /api/sabha` | `{ farmerId, crop, question, date? }` → four agents with sourced numbers, referee advice, speech text. Omit `date` for live data; pass a past monsoon date to replay it |
| `GET /api/asks` | What farmers asked, newest first (kept in memory; cleared on restart) |
| `GET /api/accuracy` | Measured accuracy: speech, satellite, forecasts, sowing advice |
| `GET /api/timemachine` | Replay of a real false start (Amreli, June 2015, IMD data) |
| `POST /api/stt`, `/api/tts` | Sarvam speech-to-text (saaras:v4) and voice (bulbul:v3), cached and rate-limited; 501 without a key |
| `POST /api/phrase` | Optional LLM rewording of on-screen agent lines (numbers and spoken advice never change) |
| `GET /api/districts`, `/api/villages`, `/api/facts`, `/api/series`, `/api/lightning`, `/api/water-storage` | National data layers: see docs/CONTRACT.md |

## Development

```bash
cd server && npm install && npm test   # backend tests
npm start                              # API on http://localhost:3000 (reads ../.env if present)
cd ../web && npm install && npm test   # frontend tests
```

The frontend lives in `web/` (React + Vite). Data scripts in `server/scripts/` rebuild every cached
file from the original public sources; `backtest.py`, `backtest-soil.py`, `check-satellite.py` and
`benchmark-stt.py` reproduce the accuracy numbers.

**Crop knowledge (121 crops).** Ask about any common Indian crop in Hindi, Gujarati, English or any of the 23
languages: when to sow it, whether to sow it now, days to harvest, temperature, rain and soil, or "which crop /
vegetable / fruit suits this month here?". Crop needs come from FAO ECOCROP (`server/data/seeds.json`, rebuilt by
`server/scripts/build-seeds.py`); the EcoCrop model sets them against the farmer's district's IMD 1991-2020 rain and
temperature normals (`server/lib/seeds.js`). Kharif and rabi seasons are India's official ones (Arthapedia). The
model rates the official sowing month suitable for 272 of 285 crop-district pairs (95.4%); temperature alone flags
the wrong season in only 41.8%, which is why answers also name the season. Seed rate, spacing and varieties differ
by state and variety and are not in the pack. With an LLM key, those and other farming questions (fertiliser timing,
crop care, animals) get a short general answer from the farm advisor, labelled as such and ending with "confirm with your
KVK"; pesticide and medicine names or doses, prices and insurance still go to the helplines.

`server/scripts/stress/` tests the understanding at scale: 54,954 generated farmer sentences (Hinglish, Hindi
and Gujarati script, Roman Gujarati, English; openers, endings, spellings), three hand-written held-out sets
(324 sentences; the last scored 79.8% before any fix, 100% after), 110,000 full answers, 30,922 rain reports,
240 Megh Sabhas and 20,000 random conversations (`node server/scripts/stress/run.mjs`, `answers.mjs`, `turns.mjs`).

## Data sources and credits

- **IMD** 0.25° daily gridded rainfall, 1901–2025 (Pai et al. 2014), India Meteorological Department
- **NASA POWER** (GPM IMERG, MERRA-2) and **NASA MODIS** NDVI via ORNL DAAC
- **Open-Meteo** forecast, ensemble (ECMWF IFS, ECMWF AIFS, NOAA GFS), previous runs, geocoding and ERA5 archive APIs
- **ISRIC SoilGrids** 2.0 (CC-BY 4.0)
- **DataMeet** Indian village boundaries (ODbL); **geoBoundaries** India districts (ODbL)
- **GeoNames** (CC-BY 4.0); map data © **OpenStreetMap** contributors
- **Google FLEURS** test recordings (CC-BY 4.0) for the speech benchmark

Demo crowd reports are simulated from IMD gauge data and labelled as such. All other numbers come from the sources above.
