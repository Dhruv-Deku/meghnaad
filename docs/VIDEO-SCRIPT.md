# MEGHNAAD demo video (about 2:30)

Everything shown is the real app (`docker compose up`, http://localhost:3000). Numbers on screen come from
`/api/accuracy` and `docs/CONTRACT.md` v3.3. Record "Watch the demo" for the 2015 part; the rest live.

| Time | Screen | Voice-over (or caption) |
|---|---|---|
| 0:00 | Story page, globe | "After the first monsoon rain, a farmer in Saurashtra has one question: sow now, or wait?" |
| 0:10 | Time Machine, June 2015, Amreli | "In June 2015, 123 mm fell. Farmers sowed. Then 27 days without rain. The seed died. In 60% of the last 125 years, a dry break of 10 days or more followed the first rain here." |
| 0:25 | Console, phone: **Watch the demo** | "Ramesh just talks to MEGHNAAD. No app to learn, no menu." Ramesh: *"Do ghante moosladhaar hui."* |
| 0:35 | Phone asks only what's missing; read-back | MEGHNAAD: *"Khet mein paani ruka?"* ... *"Maine suna: do ghante moosladhaar baarish... Sahi hai?"* Map: the raindrop lands on Chital, 120 mm. |
| 0:50 | Megh Sabha cards appear one by one | "Four agents check his words: the NASA satellite saw 127 mm, nine neighbours (simulated from IMD gauges here) about 156, the soil model, and the old sayings." |
| 1:05 | Referee: **SOW**, with the 67% history warning | "Honestly: in 2015 there was no forecast to tell. History says 67% of years had a dry spell, so MEGHNAAD warns, but it can't time the sowing from history alone. Our 30-year test showed waiting on history would leave 39% of farmers never sowing." |
| 1:20 | Scenario: **Live today**; type *"Kal jeera boun?"* | "Live, it reads today's 15-day forecast from 133 model runs." Show the answer and the Physics card. |
| 1:35 | 📍 location: search *Pune*; ask *"kal baarish hogi?"* | "Any village or town in India, or your GPS." Answer: *"Kisan bhai, Pune mein kal baarish ki ummeed nahi hai."* |
| 1:45 | Language menu: தமிழ்; type *"நாளை மழை பெய்யுமா?"* | "23 languages through Sarvam: it listens, understands and answers in Tamil, Bengali, Urdu..." |
| 1:55 | Type *"ole gire"*, then *"kaunsi dawa daalun?"* | "Damage is logged with the right helpline: crop insurance on 14447 within 72 hours. It never names a pesticide or a dose: that goes to the Kisan Call Centre." |
| 2:05 | Type *"yeh galat hai"* | "If the forecast is wrong, it says so and asks for the farmer's own report. Farmers are the rain sensor." |
| 2:15 | Proof page / accuracy numbers | "Measured, not claimed: Hindi speech 3.6% words wrong; the satellite caught 85% of big-rain days; tested on 55,000 farmer sentences in five scripts. Where it helps only a little, we say so: seed lost 27.1% to 25.0%." |
| 2:30 | Logo | "MEGHNAAD. Satellites see clouds. MEGHNAAD hears the rain." |

Notes for recording
- Run `docker compose up` with the Sarvam key for the Indian voices; without it the browser voice is used.
- Before recording, pick the scenario first, then press Watch the demo (it switches to the 2015 replay itself).
- Reset a chosen location with "Back to Chital" so the demo farmer is Ramesh.
