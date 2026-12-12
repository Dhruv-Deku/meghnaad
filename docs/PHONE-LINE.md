# Keypad phones on a real phone line (Exotel): call and talk

A farmer calls one number from any phone, even a ₹1,000 keypad phone, with no data and no app, and talks to
MEGHNAAD in Hindi on the same call:

| The caller does | MEGHNAAD does |
| --- | --- |
| Calls | "Namaste, yeh Meghnaad hai." at once, then the rain at their place ("Chital mein aaj baarish ki ummeed nahi hai") and "kheti, pashu, mausam, yojana ya mandi, kuch bhi poochhiye" |
| "kaise ho", "Meghnaad?", "dhanyavaad", "meri baat suno" | Answers at once (a ready-made voice), no filler |
| Asks anything: "meri bhains bimar hai", "kal baarish hogi?", "PM Kisan ka paisa kab aayega", "gehun mein peela rog" | Answers with the same brain as the chat. A slow answer (the AI farm advisor, 6–9 s) gets one filler that names the topic: "Achha, pashu ke baare mein dekh raha hoon" |
| "moongfali boun?" (a clear sowing question) | "Megh Sabha se poochh raha hoon", then the Megh Sabha's verdict. The Megh Sabha is named only then |
| "do ghante tez baarish hui", or keys 1 / 2 / 3 | Files the rain report on their village; the drop lands on the live map |
| "jila badalkar Jalandhar kar do", "mera gaon Rajkot hai" | Moves their place; later answers and reports are about it |
| Speaks while MEGHNAAD thinks, or talks over it | What they said is kept and answered next; talking over it stops it |
| Speaks of poison, snakebite or despair | 108, or Tele-MANAS 14416 and 112 |

The big screen shows each call's words and answer (never the number, never a cry for help).

## Setup

1. **Exotel account** (my.exotel.com). The free trial (7 days) includes the **Voicebot** applet. On a trial, callers not on
   the account type the account PIN first; add the demo phones as users or verified numbers.
2. **Server**, in `.env`:
   ```
   EXOTEL_HOOK_KEY=<long random key>        # part of the stream URL; a wrong key is refused
   PUBLIC_URL=https://<public link>
   PHONE_LINE_NUMBER=<the ExoPhone>          # shown on the big screen
   LINE_DEFAULT_PLACE=Chital                 # a new caller's place until they name theirs
   SARVAM_API_KEY=...                        # speech; SARVAM_API_KEY_BACKUP and SARVAM_API_KEYS (comma-separated)
                                             # take over in turn when a key is out of credit
   ```
3. **Call flow** in App Bazaar: **Call Start → Voicebot → Hangup**. The Voicebot URL is
   `wss://<public link>/api/phone/exotel/<EXOTEL_HOOK_KEY>/stream?greet=1`. Set the flow as the ExoPhone's app.
4. **Test**: call the ExoPhone. `GET /api/phone/exotel/<EXOTEL_HOOK_KEY>/turns` shows the last 50 turns: what
   speech-to-text heard, how it was understood (rules or AI), the filler, and the time each step took.

The older hooks (Greeting `greet` / `say` / `speak`, Passthru `key` / `voice`, and a call back with the answer) still
work for a flow without the Voicebot applet; see `server/lib/exotel.js`.

## How it is built

`server/lib/linestream.js` (the live call), `server/lib/exotel.js` (opening, hooks, voices), `server/lib/phone.js`
(the register of numbers and places, shared with the Android bridge in docs/PHONE-BRIDGE.md), and
`server/lib/ask.js` (the brain).

- Exotel streams 8 kHz 16-bit PCM over a WebSocket. A small voice detector ends a turn after 0.8 s of quiet.
- Speech-to-text is Sarvam saaras in `translit` mode: Roman Hinglish, which the word rules (tested on 55,000
  sentences) read best. Answers are Sarvam's voice, sent back as 200 ms chunks.
- The sentence is understood first (rules, instantly); a filler is played only if that kind of answer is slow.
- On a call the AI gets 6 s to read an unclear sentence and 9 s for farm advice (it always reasons first).
- Fixed lines (the hello, fillers, small-talk replies) are made once and kept in `server/state/sarvam-cache`
  (the Docker volume), so restarts and rebuilds don't pay for them again; the day's Sarvam count is kept there too.
- Nothing is recorded: each turn's audio goes to speech-to-text and is dropped. Numbers stay on the server;
  reports carry a hash.

## Limits

- Gujarati callers are answered in Hindi on the phone line (the app answers in Gujarati).
- The farm advisor takes 6–9 s; the filler covers it.
- On the trial, callers not on the account must type the PIN.
