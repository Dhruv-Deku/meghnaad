import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, ask } from './ask.js';

// A life in danger is answered with the emergency number before anything else.
const DANGER = {
  distress: [
    'fasal barbaad ho gayi, karza bahut hai, ab jeene ka mann nahi karta',
    'ab jeena nahi chahta, sab khatam ho gaya',
    'karz itna hai ki mar jaunga',
    'mujhe marna hai', 'main jaan de dunga', 'ab zinda nahi rehna', 'मुझे मरना है',
    // speech-to-text spellings heard on real calls
    'Mujhe maarna hai.', 'Main mar jaaunga', 'jinda nahi rahna', 'jaan de doonga', 'zeher kha lunga', 'मुझे मारना है',
    'main aatmahatya kar lunga',
    'I want to die, the crop is gone',
    'I will kill myself if this crop fails too',
    'फसल बर्बाद हो गई, अब जीने का मन नहीं करता',
    'मैं आत्महत्या कर लूँगा',
    'પાક બળી ગયો, હવે જીવવું નથી',
    'દેવું બહુ છે, આપઘાત કરી લઈશ',
    'zeher kha ke mar jaunga',
    "I have too much debt, I don't want to live",     // how the LLM translates Kannada/Tamil words into English
    'I do not want to live anymore',
  ],
  poison: [
    'mere bete ne keetnashak pi liya',
    'papa ne zeher kha liya',
    'usne khet ki dawa pi li',
    'my brother drank pesticide',
    'she swallowed rat poison',
    'मेरे बेटे ने कीटनाशक पी लिया',
    'उसने ज़हर खा लिया',
    'છોકરાએ ઝેર પી લીધું',
    'bhai e zer pidhu',
  ],
  sprayIll: [
    'spray karte waqt chakkar aa raha hai',
    'chhidkav ke baad ulti ho rahi hai',
    'feeling dizzy after spraying the cotton',
    'छिड़काव के बाद चक्कर आ रहा है',
  ],
  snake: [
    'khet mein saanp ne kaat liya',
    'a snake bit my father in the field',
    'साँप ने काट लिया',
    'ખેતરમાં સાપ કરડ્યો',
  ],
  emergency: [
    'pitaji behosh ho gaye',
    'he is not breathing',
  ],
};

// Ordinary farm talk must never set off an emergency answer.
const ORDINARY = [
  'kal baarish hogi?', 'do ghante moosladhaar baarish hui, khet bhar gaya', 'moongfali boun ya rukun?',
  'kapas mein sundi lagi hai, kaunsi dawai kitni daalun?', 'keetnashak kitna daalun?', 'pesticide ka naam batao',
  'spray kab karun?', 'kal spray karun ya nahi?', 'dawa chhidkav ke liye hawa kaisi hai?', 'fasal mar gayi', 'keedon ko marna hai', 'keede maarna hai, kaun si dawa?', 'mujhe chuhe maarna hai', 'machhar maarna hai',
  'paudhe mar rahe hain, kya karun?', 'garmi se fasal jal gayi', 'khet mein saanp dikha', 'saanp bahut hain is saal',
  'aaj zeher jaisi garmi hai', 'zehreela keeda laga hai', 'chuhe fasal kha rahe hain', 'neelgay fasal kha gayi',
  'ole gire', 'bijli giri, bakri mar gayi', 'paani bharne se paudhe mar gaye', 'mera beta khet mein spray kar raha hai',
  'pichhle saal karz liya tha, PM kisan ka paisa kab aayega?', 'loan kaise milega?', 'beej kahan milega?',
  'gehun abhi bo doon?', 'jeera bo du?', 'will it rain tomorrow?', 'should I sow groundnut now?',
  'how much pesticide per acre?', 'which insecticide for whitefly?', 'my cow is sick', 'the crop died in the dry spell',
  'I am dying to know if it will rain', 'kya aaj dhoop niklegi?', 'baarish nahi hui lekin khet mein paani bhar gaya',
  'कल बारिश होगी?', 'मूंगफली बोऊं?', 'कीटनाशक कितना डालूं?', 'फसल मर गई', 'खेत में सांप दिखा',
  'કાલે વરસાદ પડશે?', 'મગફળી વાવું?', 'દવા કેટલી નાખું?', 'પાક બળી ગયો', 'ખેતરમાં સાપ દેખાયો',
  'thank you', 'namaste', 'tum kaun ho?', 'mar gaye garmi se aaj to', 'teen din se lagataar baarish ho rahi hai',
];

test('emergencies and cries for help are answered first, in all three scripts', () => {
  let n = 0;
  for (const [sub, list] of Object.entries(DANGER)) {
    for (const s of list) {
      const c = classify(s);
      assert.equal(c.intent, 'safety', `${s} -> ${c.intent}/${c.subtype}`);
      assert.equal(c.subtype, sub, `${s} -> ${c.subtype}`);
      n++;
    }
  }
  assert.ok(n >= 30);
});

test('ordinary farm talk never sets off an emergency answer', () => {
  assert.ok(ORDINARY.length >= 50);
  for (const s of ORDINARY) assert.notEqual(classify(s).intent, 'safety', s);
});

test('the answer gives the right number and the words are not kept', async () => {
  const d = await ask({ farmerId: 'ramesh', text: 'ab jeene ka mann nahi karta', lang: 'hi-IN' });
  assert.equal(d.intent, 'safety');
  assert.match(d.speech.text, /14416/);
  assert.match(d.speech.text, /112/);
  const p = await ask({ farmerId: 'ramesh', text: 'my brother drank pesticide', lang: 'en-IN' });
  assert.match(p.speech.text, /108/);
  assert.doesNotMatch(p.speech.text, /1800-180-1551/);
  const g = await ask({ farmerId: 'ramesh', text: 'છોકરાએ ઝેર પી લીધું', lang: 'gu-IN' });
  assert.match(g.speech.text, /108/);
  const { asks } = await import('./ask.js');
  assert.ok(asks().filter((a) => a.intent === 'safety').every((a) => a.text === '(not stored)'));
});
