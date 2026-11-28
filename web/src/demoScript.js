// Golden path A (docs/TEAM-GUIDE.md §13): the monsoon false start, played with no mic and no keys.
import { VoiceError } from './voice.js';

export const DEMO = {
  missedCalls: 2,
  answerDelayMs: 1800,
  // Ramesh's answers to the 3 questions, then the read-back. `say` is what the voice reads.
  farmer: [
    { text: 'Aadha ghanta.', say: 'आधा घंटा।' },
    { text: 'Tez hui, phir halki.', say: 'तेज़ हुई, फिर हल्की।' },
    { text: 'Paani nahi ruka, mitti ek bitta geeli hai.', say: 'पानी नहीं रुका, मिट्टी एक बित्ता गीली है।' },
    { text: 'Haan.', say: 'हाँ।' },
  ],
  timeMachine: {
    text: 'In June 2015, farmers here sowed after 123 mm of rain. Twenty-seven dry days followed. MEGHNAAD would have said: wait.',
    lang: 'en-IN',
  },
};

const FARMER_VOICE = { pitch: 0.8, rate: 1 };

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new VoiceError('Aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(new VoiceError('Aborted')); }, { once: true });
  });
}

/**
 * A stand-in for voice.listen(): each call "hears" the next scripted line. The words appear one by
 * one as the interim transcript while the line is spoken in a lower voice, so the video sounds like a call.
 */
export function createScriptedListen(lines, { speakFn, wordMs = 160 } = {}) {
  let i = 0;
  return async function scriptedListen(lang, { onInterim, signal } = {}) {
    const line = lines[Math.min(i, lines.length - 1)];
    i += 1;
    const speaking = speakFn ? speakFn(line.say ?? line.text, lang, FARMER_VOICE) : Promise.resolve();
    const words = line.text.split(' ');
    for (let w = 1; w <= words.length; w++) {
      await sleep(wordMs, signal);
      onInterim?.(words.slice(0, w).join(' '));
    }
    await speaking;
    if (signal?.aborted) throw new VoiceError('Aborted');
    return line.text;
  };
}
