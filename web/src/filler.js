// What MEGHNAAD says while an answer takes a moment (a forecast call, a translation, the LLM), so a voice
// chat never goes silent: a short line after 1.2 s, a second one if it is still working after 8 s.
export const FIRST_MS = 1200;
export const LONG_MS = 8000;

const LINES = {
  first: {
    'hi-IN': 'Ek second, dekh raha hoon.',
    'gu-IN': 'એક સેકન્ડ, જોઉં છું.',
    'en-IN': 'One moment, let me check.',
    'mr-IN': 'एक क्षण, पाहतो.',
    'bn-IN': 'এক মুহূর্ত, দেখছি।',
    'ta-IN': 'ஒரு நிமிடம், பார்க்கிறேன்.',
    'te-IN': 'ఒక్క క్షణం, చూస్తున్నాను.',
    'kn-IN': 'ಒಂದು ಕ್ಷಣ, ನೋಡುತ್ತಿದ್ದೇನೆ.',
    'ml-IN': 'ഒരു നിമിഷം, നോക്കട്ടെ.',
    'pa-IN': 'ਇੱਕ ਪਲ, ਦੇਖ ਰਿਹਾ ਹਾਂ।',
    'od-IN': 'ଗୋଟିଏ ମୁହୂର୍ତ୍ତ, ଦେଖୁଛି।',
  },
  long: {
    'hi-IN': 'Bas thodi der aur, jawab bana raha hoon.',
    'gu-IN': 'બસ થોડી વાર, જવાબ તૈયાર કરું છું.',
    'en-IN': 'Almost there, putting the answer together.',
    'mr-IN': 'थोडा वेळ, उत्तर तयार करतोय.',
    'bn-IN': 'আর একটু, উত্তর তৈরি করছি।',
    'ta-IN': 'இன்னும் கொஞ்சம், பதில் தயார் செய்கிறேன்.',
    'te-IN': 'ఇంకొంచెం, జవాబు సిద్ధం చేస్తున్నాను.',
    'kn-IN': 'ಇನ್ನು ಸ್ವಲ್ಪ, ಉತ್ತರ ಸಿದ್ಧಮಾಡುತ್ತಿದ್ದೇನೆ.',
    'ml-IN': 'കുറച്ചുകൂടി, മറുപടി തയ്യാറാക്കുന്നു.',
    'pa-IN': 'ਬੱਸ ਥੋੜ੍ਹਾ ਹੋਰ, ਜਵਾਬ ਤਿਆਰ ਕਰ ਰਿਹਾ ਹਾਂ।',
    'od-IN': 'ଆଉ ଟିକେ, ଉତ୍ତର ତିଆରି କରୁଛି।',
  },
};

/** The waiting line for a language ('first' or 'long'); English for a language without its own line. */
export function fillerFor(lang, stage = 'first') {
  const set = LINES[stage] ?? LINES.first;
  return set[lang] ?? set['en-IN'];
}

export const FILLER_LANGS = Object.keys(LINES.first);
