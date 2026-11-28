# MEGHNAAD: Round 2 plan for two people

**Deadline: Mon 30 Nov, 11:59 pm. Our own target: submit by Mon 8 pm.** If the check bounces it back to draft (private repo, video too long), that leaves four hours to fix it.

Theme: **Livelihoods and small business.**
The brief asks for "one core flow that works end to end, not a full product". Round 3 continues the same idea, so anything we cut now becomes the finale roadmap.

---

## 1. What we build (the one core flow)

> A farmer speaks a rain report → MEGHNAAD understands it → a raindrop lands on the map → the Megh Sabha agents debate → MEGHNAAD speaks back "sow now / wait N days".

**Must have (the judges see it working):**
1. **Phone-call screen** in the browser: "missed call" buttons (1/2/3), then MEGHNAAD calls back and asks 3 questions by voice, and the farmer answers by voice.
2. **Understanding:** the speech text becomes a structured report (minutes, intensity, mm, soil class, waterlogging, confidence), with a read-back ("I heard…, correct?").
3. **Megh Sabha:** 4 agents plus a Referee. Each verdict shows its numbers and sources, and the verdicts appear one by one on screen.
4. **Spoken answer** in the farmer's language, plus a raindrop on the map.
5. **Golden path:** Ramesh, Amreli, groundnut. A "Run Demo" button plays the whole story with no mic and no keys.

**Stretch, in this order (only after the must-haves work end to end):**
6. Time Machine: replay a real past false start.
7. Thunder counter: "lightning… now thunder" gives distance, with a warning under 8 km.
8. Folk-vs-AI scoreboard.
9. 3D globe instead of a 2D map.

**Finale roadmap (say it in the deck, don't build it now):** acoustic rain gauge, GPM overpass calibration, Meghdoot mode, Raag Megh Malhar, PMFBY evidence PDF, real phone calls (Exotel/Twilio), and the fist test.

---

## 2. The rule that decides the architecture: it must work with no keys

The judges run `docker compose up` with **no .env**. So every paid service has a free fallback that actually works:

| Job | With key | No key (default, must work) |
|---|---|---|
| Speech-to-text | Sarvam STT | Browser Web Speech API (Chrome, hi-IN / gu-IN / en-IN) |
| Text-to-speech | Sarvam TTS | Browser `speechSynthesis` |
| Understanding the report | LLM, structured output | Rule-based parser: keywords plus a dialect-unit dictionary (span, ankle, half hour, tez/halki…) |
| Weather forecast | Open-Meteo (no key needed) | Cached JSON for Amreli if offline |
| Satellite rain | NASA IMERG (needs Earthdata login) | Pre-downloaded JSON for the demo region, labelled "cached" |
| Agent debate text | LLM writes each agent's line | Template sentences filled with the computed numbers |

The numbers always come from code, never from the LLM, so "every number traced to its source" is literally true.

Stack: anything, as long as it runs in Docker Compose. Suggested: **one container**, a Node/Express or FastAPI backend serving the built React (Vite) frontend on port **3000**.

---

## 3. Who does what

### Person A: Dhruv (frontend, voice, 3D, video)
- Call screen: missed-call buttons, ringing animation, mic button, live transcript with speaker and language tags
- Voice layer: Web Speech STT/TTS, with a Sarvam adapter when `/api/config` says the key is set
- Read-back and correction loop, and the "say it again / press 1-2-3" fallback UI
- Map: Leaflet or MapLibre first; upgrade to Three.js/globe on Sunday if there's time (reuse the Inkubit code)
- Megh Sabha panel: agent cards reveal one by one, and clicking a number shows its source
- Run Demo (golden path) mode
- Stretch UI: Time Machine slider, thunder counter, scoreboard
- **Owns the demo video**

### Person B: teammate (backend, agents, data, Docker, deck)
- Repo skeleton, `docker-compose.yml`, `.env.example`, README, and a fresh-clone test
- `POST /api/report`: rule parser first, LLM adapter behind a key
- Agents:
  - Satellite agent: reads cached IMERG
  - Physics agent: Open-Meteo 16-day ensemble plus a soil-water bucket model
  - Crowd agent: 30-40 seeded fake reports around Amreli plus a trust score
  - Folk agent: 15-20 **real** Ghagh/Bhadli sayings with conditions. Find them in sources, don't invent them.
  - Referee: weights, dry-spell risk %, wait days
- Time Machine data: pull Amreli daily rain from the Open-Meteo **historical archive** (free, no key) for June–July 2015–2025. Find a real false start: ≥20 mm onset, then ≥10 dry days. That gives us a real date for the demo and the deck.
- **Owns the pitch deck**

(The third team member can verify every stat in the deck and source the folk sayings.)

---

## 4. API contract (agree on this first, so both people can work in parallel)

```
GET  /api/config        -> { sarvam: bool, llm: bool, imerg: "cached"|"live" }
POST /api/report        { farmerId, text, lang }
                        -> { report: { durationMin, intensity, rainMm, soilClass,
                                       waterlogging, confidence, original },
                             readBack: "I heard ...", clarify?: "Was it more than an hour?" }
POST /api/sabha         { farmerId }
                        -> { agents: [ { name, verdict, line,
                                         numbers: [ { label, value, unit, source } ] } ],
                             referee: { advice: "sow"|"wait", waitDays, dryRiskPct, couplet? },
                             speech: { text, lang } }
GET  /api/reports       -> [ { lat, lon, rainMm, village, ts, trust } ]
GET  /api/timemachine   -> { place, days: [ { date, rainMm, soil, advice } ] }
POST /api/stt, /api/tts -> Sarvam proxy, 501 "key not set" when no key
```

Person A builds against a **mock JSON** of these responses from hour one. Person B makes them real.

---

## 5. Timeline

| When | Dhruv (A) | Teammate (B) |
|---|---|---|
| **Fri night** | Write the golden-path script (every line of the Ramesh call). Vite app with call-screen layout. | Repo, Docker Compose hello-world on :3000, mock API responses committed. |
| **Sat** | Voice works: speak → transcript → read-back → spoken answer (mock API). Map with raindrops. | Real `/report` parser and all 5 agents with real Open-Meteo. Seed crowd data. Cache IMERG. |
| **Sat night** | **Join up: the full loop works keyless, end to end.** Both test it. | |
| **Sun** | Megh Sabha panel polish, Run Demo mode, Time Machine UI, thunder. | Sarvam + LLM adapters, Time Machine data (real false start), folk sayings. **Deck draft.** |
| **Sun night** | Record a **backup video** of the working golden path. | Fresh-clone `docker compose up` test on another machine. |
| **Mon until 2 pm** | Bug fixes only. **Code freeze at 2 pm.** | README, `.env.example`, deck final, stat check. |
| **Mon 2–8 pm** | Record and edit the final ≤3 min video, upload unlisted. | Export the deck PDF (<10 MB, text-heavy), final repo check. **Submit by 8 pm.** |

---

## 6. Demo video (≤ 3:00)

| Time | Shot |
|---|---|
| 0:00–0:20 | The problem: false start, seed dies, re-sowing. One line: "Satellites see clouds. MEGHNAAD hears the rain." |
| 0:20–1:30 | **Live golden path:** missed call → MEGHNAAD calls → Ramesh answers in Gujarati-Hindi → read-back → raindrop lands. |
| 1:30–2:10 | Megh Sabha: agents appear, satellite vs crowd disagree, the Referee decides, click a number to see its source → spoken "wait 4 days". |
| 2:10–2:40 | Time Machine on the real false start ("on this date MEGHNAAD would have said wait") + thunder warning. |
| 2:40–3:00 | Works with no keys, keypad fallback, finale roadmap, team. |

Real voice on screen, not narration over slides. Show the noisy-input fallback once.

## 7. Deck (only the text is read, so write full sentences)
1. Problem: false starts, district-level forecasts, sparse gauges
2. Solution: the core flow in 4 steps
3. Users and market: rain-fed farmers (numbers with sources), plus agriculture officers, insurers, Krishi Vigyan Kendras
4. Why voice: keypad phones, people who can't read, spoken reports as sensor data
5. How it works: Megh Sabha, with traceable numbers
6. **What it depends on:** the table from section 2, with the cost of each service and what happens if it gets costly or stops working (we already have a fallback for each)
7. Launch plan: farmer producer organisations + Krishi Vigyan Kendras in Amreli, the pilot from our Impact answer (500 farmers, 20 villages, 1 kharif season), then insurers as the paying customer
8. Proof: the Time Machine result + metrics we'll measure
9. Roadmap to the finale
10. Team

## 8. Submission checklist
- [ ] Repo **public**, ≥300 lines of our own code (commit often, so the history shows the work happened during the hackathon)
- [ ] `docker compose up` on a fresh clone with **no .env** shows the main screen on :3000
- [ ] `.env.example` with placeholders, and **no real keys anywhere in the git history**
- [ ] Features that need a key show "key not set" and don't crash
- [ ] YouTube **unlisted**, ≤3:00 (not Drive or Vimeo)
- [ ] Deck PDF ≤30 pages, ≤10 MB, key points as text
- [ ] Live link (optional bonus): only if it costs nothing to keep up
- [ ] Build done hands-free with Wispr Flow (keep some screen recording of that)

## 9. Lessons from the masterclass demo failure
- Never send long audio. Keep turns short (≤15 s per clip), with timeouts on every call.
- The golden path must run offline from cached data.
- Record a backup video on Sunday night, before anything can break.
