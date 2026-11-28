# MEGHNAAD: farmers are the rain sensor

*Satellites see clouds. MEGHNAAD hears the rain.*

MEGHNAAD is a voice-first monsoon assistant for small farmers. After rain, a farmer gives a
missed call (1 = light, 2 = heavy, 3 = downpour) or simply speaks: *"aadha ghanta tez hui, mitti
ek bitta geeli"*. MEGHNAAD turns those words into millimetres of rain on the exact village, a
council of AI agents (the **Megh Sabha**) weighs satellite, forecast, neighbour and folk evidence,
and MEGHNAAD speaks one clear answer back: **sow now** or **wait N days**.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (Round 2) by team Deku_Developers.

## Run it

```bash
git clone https://github.com/Dhruv-Deku/meghnaad.git
cd meghnaad
docker compose up --build
```

Open **http://localhost:3000 in Chrome or Edge** (browser speech recognition needs Chromium).

**No `.env` and no API keys are needed.** Without keys, MEGHNAAD uses the browser's own speech
recognition and voice, a rule-based Hindi / Gujarati / English parser, and open data cached in the
image, so the demo also works offline. Keys only upgrade the voice and the wording:

| Optional key | What it upgrades | Without it |
|---|---|---|
| `SARVAM_API_KEY` | Sarvam speech-to-text and Indian voices | Browser Web Speech API |
| `LLM_API_KEY` | Natural phrasing of the agents' lines | Template sentences |

To use keys: `cp .env.example .env`, fill in what you have, and run `docker compose up` again.
Features that need a missing key answer `501 {"error":"key not set"}` instead of failing.

## How it works

1. **Report:** missed calls or a spoken answer to three questions (how long, how hard, is water standing).
2. **Understand:** the parser maps local units (*bitta* ≈ 20 cm of wet soil, *tez* ≈ 30 mm/hr,
   *moosladhaar* ≈ 60 mm/hr) to a structured report, reads it back, and asks one question if something is missing.
3. **Locate:** the village named in the sentence is matched against 18,797 Gujarat villages.
4. **Debate:** the Megh Sabha (Satellite, Physics, Crowd, Folk, Referee) computes every number in code, with its source.
5. **Answer:** one spoken sentence in the farmer's language.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/config` | Which optional keys are set |
| `POST /api/report` | `{ farmerId, text?, missedCalls?, lang, date? }` → structured report, read-back, clarifying question |
| `GET /api/reports` | Farmer reports for the map (demo reports are flagged `simulated: true`) |
| `POST /api/sabha` | `{ farmerId, crop, question, date? }` → four agents with sourced numbers, referee advice, speech text. Omit `date` for live data; pass a past monsoon date to replay it |
| `GET /api/timemachine` | Replay of a real false start (Amreli, June 2015, IMD data) |
| `POST /api/stt`, `/api/tts` | Sarvam speech-to-text (saaras:v4) and voice (bulbul:v3), cached and rate-limited; 501 without a key |
| `POST /api/phrase` | Optional LLM rewording of on-screen agent lines (numbers and spoken advice never change) |
| `GET /api/districts`, `/api/villages`, `/api/facts`, `/api/series`, `/api/lightning`, `/api/water-storage` | National data layers: see docs/CONTRACT.md |

## Development

```bash
cd server && npm install && npm test   # parser tests
npm start                              # API on http://localhost:3000 (reads ../.env if present)
```

The frontend lives in `web/` (React + Vite). Data scripts in `server/scripts/` rebuild every cached
file from the original public sources.

## Data sources and credits

- **IMD** 0.25° daily gridded rainfall, 1901–2025 (Pai et al. 2014), India Meteorological Department
- **NASA POWER** (GPM IMERG, MERRA-2) and **NASA MODIS** NDVI via ORNL DAAC
- **Open-Meteo** forecast, ensemble (ECMWF IFS, ECMWF AIFS, NOAA GFS) and ERA5 archive APIs
- **ISRIC SoilGrids** 2.0 (CC-BY 4.0)
- **DataMeet** Indian village boundaries (ODbL); **geoBoundaries** India districts (ODbL)
- **GeoNames** (CC-BY 4.0); map data © **OpenStreetMap** contributors

Demo crowd reports are simulated and labelled as such. All other numbers come from the sources above.
