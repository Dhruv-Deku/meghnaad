# Real reports before the finale

Goal: 20-50 real rain reports from real villages before 13 Dec, so the map on stage shows real farmers, not demo
data. Send the message below to family, a KVK, or a farmer group's WhatsApp. The link works only while the PC, the
MEGHNAAD container and the Tailscale funnel on port 8443 are on.

Link: https://fireledger.tail4eddbd.ts.net:8443/#/r

Farmers who want to measure: the ₹20 bottle gauge, printable with build steps, is at https://fireledger.tail4eddbd.ts.net:8443/#/gauge. After rain they say "bottle mein 3 nishaan" on the report page.

A dry day counts. In December most reports will be "no rain", and that is useful data.

## Hindi

नमस्ते! हम MEGHNAAD बना रहे हैं: किसानों की आवाज़ से बारिश का नक्शा, ताकि बुवाई का सही समय पता चले।
आज आपके गाँव में बारिश हुई या नहीं, 30 सेकंड में बताइए: https://fireledger.tail4eddbd.ts.net:8443/#/r
1. भाषा चुनिए  2. "Use my location" दबाइए या गाँव का नाम लिखिए  3. बोलिए या लिखिए: बारिश हुई या नहीं, कितनी देर।
नाम या फ़ोन नंबर नहीं लिया जाता। बारिश न हुई हो, तब भी बताइए।

## Gujarati

નમસ્તે! અમે MEGHNAAD બનાવી રહ્યા છીએ: ખેડૂતોના અવાજથી વરસાદનો નકશો, જેથી વાવણીનો સાચો સમય ખબર પડે.
આજે તમારા ગામમાં વરસાદ પડ્યો કે નહીં, 30 સેકન્ડમાં જણાવો: https://fireledger.tail4eddbd.ts.net:8443/#/r
1. ભાષા પસંદ કરો  2. "Use my location" દબાવો અથવા ગામનું નામ લખો  3. બોલો અથવા લખો: વરસાદ પડ્યો કે નહીં, કેટલો સમય.
નામ કે ફોન નંબર લેવાતો નથી. વરસાદ ન પડ્યો હોય તો પણ જણાવો.

## English

Hi! We're building MEGHNAAD: a rain map made from farmers' voices, so farmers know when it is safe to sow.
Did it rain in your village today? Tell us in 30 seconds: https://fireledger.tail4eddbd.ts.net:8443/#/r
1. Pick a language  2. Tap "Use my location" or type your village  3. Say or type whether it rained, and for how long.
No name or phone number is kept. If it didn't rain, tell us that too.

## Checking what came in

`GET /api/reports/real?days=7` lists them. On stage, say "show the real farmers".
