# Real reports before the finale

Goal: 20-50 real rain reports from real villages, and 3-5 farmers' voice notes, before 13 Dec, so the map on stage
shows real farmers, not demo data. Send the message below to family, a KVK, or a farmer group's WhatsApp.

Before sending, replace:
- `{LINK}` with the public link (the PC, the MEGHNAAD container and the Tailscale funnel on port 8443 must be on).
  The old `fireledger.tail4eddbd.ts.net` address stopped working when the PC was reset on 10 Dec; after the old
  `fireledger` device is removed in the Tailscale admin and this PC is renamed `fireledger`, it works again.
- `{NUMBER}` with the bridge phone's number (docs/PHONE-BRIDGE.md), or delete the keypad line if the bridge is not running.

Farmers who want to measure: the ₹20 bottle gauge, printable with build steps, is at `{LINK}/#/gauge`. After rain
they say "bottle mein 3 nishaan" on the report page.

A dry day counts. In December most reports will be "no rain", and that is useful data.

## Hindi

नमस्ते! हम MEGHNAAD बना रहे हैं: किसानों की आवाज़ से बारिश का नक्शा, ताकि बुवाई का सही समय पता चले।
आज आपके गाँव में बारिश हुई या नहीं, 30 सेकंड में बताइए: {LINK}/#/r
1. भाषा चुनिए  2. "Use my location" दबाइए या गाँव का नाम लिखिए  3. बोलिए या लिखिए: बारिश हुई या नहीं, कितनी देर।
कीपैड फ़ोन है? {NUMBER} पर SMS भेजिए: GAON आपके गाँव का नाम। बारिश के बाद missed call दीजिए: 1 बार हल्की, 2 बार तेज़, 3 बार मूसलाधार।
नाम या फ़ोन नंबर नक्शे पर नहीं दिखता। बारिश न हुई हो, तब भी बताइए।

एक मदद और: 20 सेकंड का voice note भेजिए: पहली बारिश के बाद आप बुवाई का फ़ैसला कैसे करते हैं, और कभी बीज सूखे में गया तो क्या हुआ? (बताइए कि हम यह आवाज़ अपने demo में सुना सकते हैं या नहीं।)

## Gujarati

નમસ્તે! અમે MEGHNAAD બનાવી રહ્યા છીએ: ખેડૂતોના અવાજથી વરસાદનો નકશો, જેથી વાવણીનો સાચો સમય ખબર પડે.
આજે તમારા ગામમાં વરસાદ પડ્યો કે નહીં, 30 સેકન્ડમાં જણાવો: {LINK}/#/r
1. ભાષા પસંદ કરો  2. "Use my location" દબાવો અથવા ગામનું નામ લખો  3. બોલો અથવા લખો: વરસાદ પડ્યો કે નહીં, કેટલો સમય.
કીપેડ ફોન છે? {NUMBER} પર SMS મોકલો: ગામ તમારા ગામનું નામ. વરસાદ પછી મિસ્ડ કૉલ આપો: 1 વાર હળવો, 2 વાર જોરદાર, 3 વાર મુશળધાર.
નામ કે ફોન નંબર નકશા પર દેખાતો નથી. વરસાદ ન પડ્યો હોય તો પણ જણાવો.

એક મદદ વધુ: 20 સેકન્ડનો voice note મોકલો: પહેલા વરસાદ પછી તમે વાવણીનો નિર્ણય કેવી રીતે લો છો, અને ક્યારેય બિયારણ સૂકામાં ગયું તો શું થયું? (કહો કે આ અવાજ અમે અમારા demo માં સંભળાવી શકીએ કે નહીં.)

## English

Hi! We're building MEGHNAAD: a rain map made from farmers' voices, so farmers know when it is safe to sow.
Did it rain in your village today? Tell us in 30 seconds: {LINK}/#/r
1. Pick a language  2. Tap "Use my location" or type your village  3. Say or type whether it rained, and for how long.
Keypad phone? SMS "GAON your village" to {NUMBER}. After rain, give missed calls: 1 light, 2 heavy, 3 very heavy.
No name or phone number is shown on the map. If it didn't rain, tell us that too.

One more favour: send a 20-second voice note: how do you decide when to sow after the first rain, and has seed ever
died in a dry spell? (Tell us whether we may play your voice in our demo.)

## Checking what came in

`GET /api/reports/real?days=7` lists them (phone reports show `channel: missed_call` or `sms`). On stage, say
"show the real farmers". Play only the voice notes whose senders said yes.
