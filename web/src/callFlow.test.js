import { describe, it, expect } from 'vitest';
import { callReducer, initialCallState, classifyYesNo, classifyPart, promptFor, offeredOption } from './callFlow.js';

const run = (events, state = initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' })) =>
  events.reduce(callReducer, state);

const toQ3 = [
  { type: 'MISSED_CALL', count: 2 },
  { type: 'ANSWER_CALL' },
  { type: 'HEARD', text: 'aadha ghanta' },
  { type: 'ASK_RESULT', result: { intent: 'rain_report' } },
  { type: 'HEARD', text: 'tez hui, phir halki' },
];

const report = { durationMin: 30, intensity: 'heavy', rainMm: 15 };

describe('classifyYesNo', () => {
  it.each(['haan', 'Haan.', 'han', 'ha', 'yes', 'हाँ', 'हां', 'हा', 'barabar', ' हाँ जी '])('"%s" is yes', (t) => {
    expect(classifyYesNo(t)).toBe('yes');
  });
  it.each(['nahi', 'Nahi!', 'na', 'no', 'नहीं', 'ना', 'nathi'])('"%s" is no', (t) => {
    expect(classifyYesNo(t)).toBe('no');
  });
  it.each(['pata nahi kitna', 'aadha ghanta', '', null])('"%s" is null', (t) => {
    expect(classifyYesNo(t)).toBe(null);
  });
});

describe('classifyPart', () => {
  it('maps duration, intensity and soil words in Roman and Devanagari', () => {
    expect(classifyPart('der galat hai')).toBe(0);
    expect(classifyPart('समय')).toBe(0);
    expect(classifyPart('kitni tez')).toBe(1);
    expect(classifyPart('मिट्टी')).toBe(2);
    expect(classifyPart('kuch aur')).toBe(null);
  });
});

describe('callReducer', () => {
  it('missed call rings, answering asks the open question', () => {
    const s = run(toQ3.slice(0, 2));
    expect(s.phase).toBe('open');
    expect(s.missedCalls).toBe(2);
  });

  it('after q3 emits exactly one submit with the 3 answers joined plus missedCalls', () => {
    const s = run([...toQ3, { type: 'HEARD', text: 'paani nahi ruka, mitti ek bitta geeli' }]);
    expect(s.phase).toBe('submitting');
    expect(s.submitSeq).toBe(1);
    expect(s.submit).toEqual({
      farmerId: 'ramesh',
      text: 'aadha ghanta tez hui, phir halki paani nahi ruka, mitti ek bitta geeli',
      missedCalls: 2,
      lang: 'hi-IN',
    });
  });

  it('a non-null clarify asks it, and its answer goes into one follow-up submit', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'mitti geeli' }]);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: null, clarify: 'Ek ghante se kam ya zyada?' });
    expect(s.phase).toBe('clarify');
    expect(promptFor(s).text).toBe('Ek ghante se kam ya zyada?');
    s = callReducer(s, { type: 'HEARD', text: 'kam' });
    expect(s.phase).toBe('submitting');
    expect(s.submitSeq).toBe(2);
    expect(s.submit.text).toBe('aadha ghanta tez hui, phir halki mitti geeli kam');
  });

  it('read-back yes confirms', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'mitti geeli' }]);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: 'Maine suna... Sahi hai?', clarify: null });
    expect(s.phase).toBe('readBack');
    s = callReducer(s, { type: 'HEARD', text: 'हाँ' });
    expect(s.phase).toBe('confirmed');
    expect(s.report).toEqual(report);
  });

  it('a null readBack skips the read-back step', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'mitti geeli' }]);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: null, clarify: null });
    expect(s.phase).toBe('confirmed');
  });

  it('read-back no re-asks only the wrong part, then resubmits', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'mitti geeli' }]);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: 'Sahi hai?', clarify: null });
    s = callReducer(s, { type: 'HEARD', text: 'nahi' });
    expect(s.phase).toBe('whichPart');
    s = callReducer(s, { type: 'HEARD', text: 'kitni tez' });
    expect(s.phase).toBe('asking');
    expect(s.qIndex).toBe(1);
    s = callReducer(s, { type: 'HEARD', text: 'halki thi' });
    expect(s.phase).toBe('submitting');
    expect(s.answers).toEqual(['aadha ghanta', 'halki thi', 'mitti geeli']);
    expect(s.submit.text).toBe('aadha ghanta halki thi mitti geeli');
  });

  it('an unclear read-back answer re-asks and counts as a failure', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'mitti geeli' }]);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: 'Sahi hai?', clarify: null });
    const turn = s.turn;
    s = callReducer(s, { type: 'HEARD', text: 'pata nahi kitna' });
    expect(s.phase).toBe('readBack');
    expect(s.failures).toBe(1);
    expect(s.turn).toBe(turn + 1);
  });

  it('two listen failures switch the chat to typing, on the same question', () => {
    let s = run(toQ3.slice(0, 2));
    expect(s.voice).toBe(true);                  // a call (Run Demo) listens after each line
    s = callReducer(s, { type: 'LISTEN_FAILED' });
    expect([s.phase, s.voice]).toEqual(['open', true]);
    s = callReducer(s, { type: 'LISTEN_FAILED' });
    expect([s.phase, s.voice]).toEqual(['open', false]);
  });

  it('a fatal listen failure (no SpeechRecognition) switches to typing at once', () => {
    const s = run([...toQ3.slice(0, 2), { type: 'LISTEN_FAILED', fatal: true }]);
    expect([s.phase, s.voice]).toEqual(['open', false]);
  });

  it('a typed first message starts a chat straight away: no missed call, no fixed questions', () => {
    const s = run([{ type: 'START_CHAT', text: 'kal baarish hogi kya?' }]);
    expect([s.phase, s.voice, s.missedCalls]).toEqual(['routing', false, null]);
    expect(s.ask.text).toBe('kal baarish hogi kya?');
  });

  it('a spoken first message keeps listening after MEGHNAAD answers', () => {
    const s = run([{ type: 'START_CHAT', text: 'ole gire', voice: true },
      { type: 'ASK_RESULT', result: { intent: 'event', speech: { text: 'Likh liya.' } } }]);
    expect([s.phase, s.voice]).toEqual(['answer', true]);
  });

  it('a new message after the advice starts a fresh chat', () => {
    const done = run([{ type: 'START_CHAT', text: 'kal baarish hogi kya?' }, { type: 'ASK_RESULT', result: { intent: 'done' } }]);
    expect(done.phase).toBe('bye');
    const again = callReducer(done, { type: 'START_CHAT', text: 'gehun mein sinchai karun?' });
    expect([again.phase, again.askSeq, again.ask.text]).toEqual(['routing', 2, 'gehun mein sinchai karun?']);
  });

  it('one silence repeats the question, a second ends politely with the report kept', () => {
    let s = run(toQ3.slice(0, 2));
    const turn = s.turn;
    s = callReducer(s, { type: 'SILENCE' });
    expect(s.phase).toBe('open');
    expect(s.turn).toBe(turn + 1);
    s = callReducer(s, { type: 'SILENCE' });
    expect(s.phase).toBe('ended');
    expect(s.endedPolitely).toBe(true);
    expect(s.missedCalls).toBe(2);
  });

  it('a report error moves to the error phase', () => {
    let s = run([...toQ3, { type: 'HEARD', text: 'x' }]);
    s = callReducer(s, { type: 'REPORT_ERROR', message: 'server down' });
    expect(s.phase).toBe('error');
    expect(s.error).toBe('server down');
  });

  it('promptFor gives Roman text plus a Devanagari line to speak in hi-IN', () => {
    const s = run(toQ3.slice(0, 2));
    const p = promptFor(s);
    expect(p.text).toMatch(/kya hua\?/);
    expect(p.say).toMatch(/बारिश/);
    expect(p.lang).toBe('hi-IN');
  });
});

describe('REASK', () => {
  it('asks the current question again, only while a question is open', () => {
    const asking = { ...initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' }), phase: 'asking', qIndex: 1, turn: 5 };
    expect(callReducer(asking, { type: 'REASK' })).toMatchObject({ phase: 'asking', qIndex: 1, turn: 6 });
    const idle = initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' });
    expect(callReducer(idle, { type: 'REASK' })).toBe(idle);
  });
});

describe('understanding the farmer (from real calls)', () => {
  const asked = (phase, extra = {}) => ({ ...initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' }), phase, turn: 3, ...extra });
  const report = { durationMin: 30, intensity: 'light' };

  it('a "yes" to the option a follow-up offers counts as that option', () => {
    expect(offeredOption('Mitti kitni geeli hai? Ek bitta?')).toBe('Ek bitta');
    expect(offeredOption('How wet is the soil? About one hand-span deep?')).toBe('About one hand-span deep');
    expect(offeredOption('Baarish kitni der hui? Ek ghante se kam ya zyada?')).toBe(null); // a choice, not an option
    const s = callReducer(asked('clarify', { clarify: 'Mitti kitni geeli hai? Ek bitta?', answers: ['आधा घंटा', 'हल्की', 'थोड़ी गली है'] }), { type: 'HEARD', text: 'हां एक बेटा' });
    expect(s.phase).toBe('submitting');
    expect(s.submit.text).toMatch(/हां एक बेटा Ek bitta$/);
  });

  it('asks at most two follow-ups, then reads back what it has', () => {
    let s = { ...asked('submitting'), answers: ['a', 'b', 'c'] };
    const res = { type: 'REPORT_RESULT', report, readBack: 'Maine suna: aadha ghanta halki baarish. Sahi hai?', clarify: 'Mitti kitni geeli hai? Ek bitta?' };
    s = callReducer(s, res);
    expect(s.phase).toBe('clarify');
    s = callReducer(s, { type: 'HEARD', text: 'एक बिट' });
    s = callReducer(s, res);
    expect(s.phase).toBe('clarify');
    s = callReducer(s, { type: 'HEARD', text: 'एक' });
    s = callReducer(s, res);
    expect(s.phase).toBe('readBack');
  });

  it('a correction replaces the old follow-up answer about that part', () => {
    let s = { ...asked('submitting'), answers: ['2 hours', 'light', 'water is standing'] };
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: null, clarify: 'How wet is the soil? About one hand-span deep?' });
    s = callReducer(s, { type: 'HEARD', text: 'about one half a hand span deep' });
    expect(s.submit.text).toMatch(/half a hand span/);
    s = callReducer(s, { type: 'REPORT_RESULT', report, readBack: 'I heard: ... Is that right?', clarify: null });
    s = callReducer(s, { type: 'HEARD', text: 'no' });
    expect(s.phase).toBe('whichPart');
    s = callReducer(s, { type: 'HEARD', text: 'the soil' });
    expect(s).toMatchObject({ phase: 'asking', qIndex: 2, correcting: true });
    s = callReducer(s, { type: 'HEARD', text: 'soil is pretty wet' });
    expect(s.submit.text).not.toMatch(/half a hand span/);
    expect(s.submit.text).toMatch(/soil is pretty wet/);
  });

  it('understands how people name the part that was wrong', () => {
    expect(classifyPart('how long')).toBe(0);
    expect(classifyPart('long')).toBe(0);
    expect(classifyPart('two hours')).toBe(0);
    expect(classifyPart('how hard')).toBe(1);
    expect(classifyPart('it was heavy')).toBe(1);
    expect(classifyPart('the soil')).toBe(2);
    expect(classifyPart('everything')).toBe('all');
    expect(classifyPart('sab galat hai')).toBe('all');
    const s = callReducer(asked('whichPart'), { type: 'HEARD', text: 'everything' });
    expect(s).toMatchObject({ phase: 'asking', qIndex: 0, correcting: false });
  });

  it('hears a "no" that is not the first word, but not "I don\'t know"', () => {
    expect(classifyYesNo("nose not no it's not no")).toBe('no');
    expect(classifyYesNo('it is wrong')).toBe('no');
    expect(classifyYesNo('pata nahi kitna')).toBe(null);
    expect(classifyYesNo("I don't know")).toBe(null);
    expect(classifyYesNo('हां सही है')).toBe('yes');
  });
});

describe('questions the farmer already answered are skipped', () => {
  const start = [{ type: 'MISSED_CALL', count: 3 }, { type: 'ANSWER_CALL' }];
  const RAIN = { type: 'ASK_RESULT', result: { intent: 'rain_report' } };

  it('one sentence with all three parts goes straight to the server', () => {
    const s = run([...start, { type: 'HEARD', text: 'Do ghante moosladhaar hui, khet mein paani bhar gaya, mitti ek bitta geeli' }, RAIN]);
    expect(s.phase).toBe('submitting');
    expect(s.submit.text).toContain('moosladhaar');
  });

  it('duration and intensity together: the next question is about the field', () => {
    const s = run([...start, { type: 'HEARD', text: 'Do ghante moosladhaar hui' }, RAIN]);
    expect([s.phase, s.qIndex]).toEqual(['asking', 2]);
  });

  it('works in Devanagari too', () => {
    const s = run([...start, { type: 'HEARD', text: 'दो घंटे मूसलाधार बारिश हुई' }, RAIN]);
    expect(s.qIndex).toBe(2);
  });

  it('a bare duration still gets the intensity question', () => {
    expect(run([...start, { type: 'HEARD', text: 'aadha ghanta' }, RAIN]).qIndex).toBe(1);
  });
});

describe('the farmer can say anything', () => {
  const start = [{ type: 'MISSED_CALL', count: 2 }, { type: 'ANSWER_CALL' }];

  it('the first answer is sent to the router, once', () => {
    const s = run([...start, { type: 'HEARD', text: 'kal baarish hogi kya?' }]);
    expect(s.phase).toBe('routing');
    expect(s.ask).toEqual({ farmerId: 'ramesh', text: 'kal baarish hogi kya?', lang: 'hi-IN', context: null });
    expect(s.askSeq).toBe(1);
  });

  it('a question gets its answer spoken, then "aur kuch?"; "nahi" ends the call', () => {
    const answered = run([...start, { type: 'HEARD', text: 'kal baarish hogi kya?' },
      { type: 'ASK_RESULT', result: { intent: 'forecast', speech: { text: 'Ramesh bhai, kal 5 mm baarish ka anumaan hai.' } } }]);
    expect(answered.phase).toBe('answer');
    expect(promptFor(answered).text).toBe('Ramesh bhai, kal 5 mm baarish ka anumaan hai. Aur kuch poochna hai?');
    const again = callReducer(answered, { type: 'HEARD', text: 'ole gire' });
    expect([again.phase, again.askSeq]).toEqual(['routing', 2]);
    const bye = callReducer(again, { type: 'ASK_RESULT', result: { intent: 'done' } });
    expect(bye.phase).toBe('bye');
  });

  it('a sow / irrigate question hands the crop and question to the Megh Sabha', () => {
    const s = run([...start, { type: 'HEARD', text: 'gehun mein sinchai karun?' },
      { type: 'ASK_RESULT', result: { intent: 'decision', crop: 'wheat', question: 'irrigate' } }]);
    expect(s.phase).toBe('deciding');
    expect(s.decision).toEqual({ crop: 'wheat', question: 'irrigate', text: 'gehun mein sinchai karun?', id: 1 });
  });

  it('if the router fails, the call carries on as a rain report', () => {
    const s = run([...start, { type: 'HEARD', text: 'aadha ghanta tez hui' }, { type: 'ASK_ERROR' }]);
    expect([s.phase, s.qIndex]).toEqual(['asking', 2]);
  });

  it('silence after an answer ends the call kindly', () => {
    const s = run([...start, { type: 'HEARD', text: 'kal baarish hogi kya?' },
      { type: 'ASK_RESULT', result: { intent: 'forecast', speech: { text: 'x' } } }, { type: 'SILENCE' }]);
    expect(s.phase).toBe('bye');
  });
});

describe('follow-ups and two things at once', () => {
  const start = [{ type: 'MISSED_CALL', count: 2 }, { type: 'ANSWER_CALL' }];
  const ctx = { intent: 'forecast', subtype: 'rain', when: 'tomorrow', place: { village: 'Rajkot', lat: 22.3, lon: 70.8 } };

  it('the last answer\'s context goes with the next sentence, so "aur kal?" can follow on', () => {
    const answered = run([...start, { type: 'HEARD', text: 'Rajkot mein kal baarish hogi?' },
      { type: 'ASK_RESULT', result: { intent: 'forecast', speech: { text: 'Rajkot mein kal...' }, context: ctx } }]);
    const next = callReducer(answered, { type: 'HEARD', text: 'aur parso?' });
    expect(next.ask.context).toEqual(ctx);
  });

  it('rain plus a question: the rain questions first, the question kept for the Megh Sabha', () => {
    const s = run([...start, { type: 'HEARD', text: 'do ghante tez baarish hui, ab moongfali boun?' },
      { type: 'ASK_RESULT', result: { intent: 'rain_report', crop: 'groundnut', question: 'sow' } }]);
    expect([s.phase, s.qIndex]).toEqual(['asking', 2]);
    expect(s.pending).toEqual({ crop: 'groundnut', question: 'sow' });
  });

  it('"ab kya karun?" goes to the Megh Sabha with the scenario\'s own question', () => {
    const s = run([...start, { type: 'HEARD', text: 'ab kya karun?' },
      { type: 'ASK_RESULT', result: { intent: 'decision', crop: null, question: null } }]);
    expect([s.phase, s.decision.question]).toEqual(['deciding', null]);
  });
});

describe('languages without their own lines here (Tamil, Bengali, Urdu...)', () => {
  const ta = (events) => run(events, initialCallState({ farmerId: 'ramesh', lang: 'ta-IN' }));

  it('MEGHNAAD\'s own lines come in English, marked for translation, in the farmer\'s language code', () => {
    const p = promptFor(ta([{ type: 'MISSED_CALL', count: 2 }, { type: 'ANSWER_CALL' }]));
    expect([p.lang, p.translate]).toEqual(['ta-IN', true]);
    expect(p.text).toMatch(/what happened/);
  });

  it('the server\'s answer is used as it is; only "anything else?" is left to translate', () => {
    const p = promptFor(ta([{ type: 'START_CHAT', text: 'நாளை மழை பெய்யுமா?' },
      { type: 'ASK_RESULT', result: { intent: 'forecast', speech: { text: 'ரமேஷ், நாளை மழை இல்லை.' } } }]));
    expect([p.text, p.tail, p.translate]).toEqual(['ரமேஷ், நாளை மழை இல்லை.', 'Anything else?', undefined]);
  });

  it('a rain report in Tamil works from the English the server understood', () => {
    const s = ta([{ type: 'START_CHAT', text: 'இரண்டு மணி நேரம் கனமழை' },
      { type: 'ASK_RESULT', result: { intent: 'rain_report', understood: 'It rained heavily for two hours' } }]);
    expect([s.phase, s.qIndex, s.answers[0]]).toEqual(['asking', 2, 'It rained heavily for two hours']);
  });
});

describe('switching language by speaking', () => {
  it('a clear sentence in another language switches; "ok", "bye" and Hindi heard as Marathi do not', async () => {
    const { shouldSwitch } = await import('./callFlow.js');
    expect(shouldSwitch('நாளைக்கு மழை வருமா கிராமத்தில்', 'ta-IN')).toBe(true);
    expect(shouldSwitch('उद्या पाऊस पडेल का', 'mr-IN')).toBe(true);
    expect(shouldSwitch('ok bye', 'en-IN')).toBe(false);
    expect(shouldSwitch('कल बारिश होगी क्या, मेरे खेत में', 'mr-IN')).toBe(false);
  });
  it('the server saying yes in Tamil ("Tamil mein bolo") moves the call to Tamil', () => {
    let s = callReducer(initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' }), { type: 'START_CHAT', text: 'Tamil mein bolo' });
    s = callReducer(s, { type: 'ASK_RESULT', result: { intent: 'set_lang', newLang: 'ta-IN', speech: { text: 'சரி', lang: 'ta-IN' } } });
    expect(s.lang).toBe('ta-IN');
    expect(s.phase).toBe('answer');
  });
});
