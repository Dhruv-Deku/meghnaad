// Golden path A (docs/CONTRACT.md, updated to the real 2015 data): the monsoon false start, played with no
// mic and no keys, on the 25 June 2015 replay. Ramesh answers whatever MEGHNAAD actually asks: the server may
// add a follow-up ("Mitti kitni geeli hai? Ek bitta?") when an answer leaves the soil out.
import { VoiceError } from './voice.js';

export const DEMO = {
  missedCalls: 3,
  answerDelayMs: 1800,
  // Ramesh's lines. `when` matches the question he is answering (checked in this order, so the read-back's
  // "Sahi hai?" wins even though it repeats "ek bitta"); `say` is what the voice reads.
  farmer: [
    { when: /sahi hai|is that right|correct/i, text: 'Haan.', say: 'हाँ।', repeat: true },
    { when: /kitni der|how long/i, text: 'Do ghante moosladhaar hui.', say: 'दो घंटे मूसलाधार हुई।' },
    { when: /kitni tez|how hard/i, text: 'Moosladhaar.', say: 'मूसलाधार।' },
    { when: /paani ruka|standing water/i, text: 'Haan, khet mein paani bhar gaya.', say: 'हाँ, खेत में पानी भर गया।' },
    { when: /mitti|ek bitta|soil/i, text: 'Haan, ek bitta geeli hai.', say: 'हाँ, एक बित्ता गीली है।' },
  ],
  timeMachine: {
    text: 'In June 2015, farmers here sowed the day after 123 millimetres of rain. Twenty-seven dry days followed. '
      + 'No forecast was available that day. With a correct ten-day forecast, MEGHNAAD would have said wait. '
      + 'Live, it reads today\'s fifteen-day forecast.',
    lang: 'en-IN',
  },
  // Golden path B: the live jeera question.
  jeera: { text: 'Kal jeera boun?', say: 'कल जीरा बोऊँ?' },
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
  const used = new Set();
  return async function scriptedListen(lang, { onInterim, signal, prompt } = {}) {
    // The line that answers this question; else the next unused line; else the last one again.
    let k = prompt ? lines.findIndex((l, j) => l.when?.test(prompt) && (l.repeat || !used.has(j))) : -1;
    if (k < 0) k = lines.findIndex((l, j) => !used.has(j));
    if (k < 0) k = lines.length - 1;
    used.add(k);
    const line = lines[k];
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
