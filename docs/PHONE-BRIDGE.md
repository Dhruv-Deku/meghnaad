# Keypad phones: missed calls and SMS

A farmer with any phone, even a keypad phone, can use MEGHNAAD without data or an app:

| The farmer does | MEGHNAAD does |
| --- | --- |
| SMS `GAON CHITAL` (or `ગામ ચિતલ`) | Registers the number's village and replies how to report |
| 1, 2 or 3 missed calls within 45 s after rain | Files light, heavy or very heavy rain on that village, puts the drop on the live map, replies by SMS |
| SMS `do ghante tez baarish hui` | Files the rain report and replies with what it understood |
| SMS `kal baarish hogi?`, `moongfali boun?`, `gehun bo du?` | Answers like the chat, from the same rules, forecasts and Megh Sabha, for their village |
| SMS about poisoning or despair | Replies with 108, or Tele-MANAS 14416 and 112, at once |

How it works: an Android phone with a SIM runs `phone-bridge/termux-bridge.sh`. It posts every missed call and
SMS to MEGHNAAD (`POST /api/phone/inbound`) and sends the replies MEGHNAAD queues (`GET /api/phone/outbox`).
Numbers stay on the server (`server/state/phones.json`, gitignored, in the Docker volume); reports and the map carry
only a hash of the number.

## Setup (about 20 minutes)

1. **Server.** Put a long random key in `.env`: `PHONE_BRIDGE_KEY=...` and restart. Without it the endpoints answer 501.
   The public link must be on (the bridge phone reaches the server over the internet).
2. **Bridge phone.** Any Android phone with a SIM and an SMS pack. Install **Termux** and **Termux:API** from
   F-Droid (the Play Store builds are outdated). In Termux:
   ```
   pkg install termux-api jq curl
   termux-call-log -l 1     # allow Call log
   termux-sms-list -l 1     # allow SMS
   termux-sms-send -n <your own number> test    # allow sending SMS
   ```
   Turn off battery optimisation for Termux and Termux:API.
3. **Run.** Copy `phone-bridge/termux-bridge.sh` to the phone, then:
   ```
   export MEGHNAAD_URL=https://<public link>
   export PHONE_BRIDGE_KEY=<same key as the server>
   bash termux-bridge.sh --check    # shows what it reads, sends nothing
   bash termux-bridge.sh
   ```
4. **Test from another phone.** SMS `GAON CHITAL` to the bridge SIM: a reply comes within ~10 s. Then give two
   missed calls: a drop lands on the map and an SMS says "tez baarish darj".

`GET /api/phone/status` shows how many numbers are registered and how many replies wait (no numbers).

## Limits

- One SIM handles one call at a time; missed calls are short, so a queue of people works, slowly.
- Replies cost the bridge SIM's normal SMS rate.
- Missed calls carry only light / heavy / very heavy. A spoken conversation on a keypad phone needs a real phone
  line (IVR from Exotel, Plivo or similar), which needs business KYC.

## Neighbours confirm (the network on stage)

Every new real report with rain (a missed call, an SMS, or the QR report page) asks up to 3 registered phones within
15 km: "Chital ke paas baarish ki khabar aayi. Aapke yahan bhi hui? 1 baar = haan, 2 baar = nahi." For 2 minutes
their missed calls (or an SMS "haan" / "nahi") are the answer, not a new report. More yes than no marks the report
confirmed: its drop turns green on the map and its trust rises to 0.9.

On stage, say "show the real farmers": the map shows this week's real reports, the count with how many neighbours
confirmed, and a panel with the QR code and, if `PHONE_BRIDGE_NUMBER` is set in `.env`, the number to give missed
calls to. For the hall: everyone registers with `GAON ELECTRONIC CITY` (or any nearby place), so they are each
other's neighbours.
