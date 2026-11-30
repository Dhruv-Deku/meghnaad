// Optional LLM rewrite of the Megh Sabha's on-screen agent lines in plain, warm language. Every number
// must survive unchanged, otherwise the template line is kept. The spoken advice is NEVER rewritten:
// it comes from sourced crop rules, and in testing an LLM rewrite dropped a jeera over-watering
// warning without changing any number. The decision itself is never touched.
import { askLLM, extractJson, keepsNumbers, llmEnabled, lastLLMError } from '../lib/llm.js';
import { FARM_BANNED } from '../lib/ask.js';

const SYSTEM = `You rewrite short weather-evidence sentences for small farmers in India.
Rules: keep every number exactly as given; never add or drop a number, a fact, a warning or advice;
keep each line under 30 words; plain English a farmer's family member understands.
Also write "next": one or two sentences on what the farmer should do in the next few days, consistent with the
decision. Use no number that is not already in the lines or the decision. Never name a pesticide, fungicide,
herbicide or brand, and never give a chemical dose.
Reply with JSON only: {"lines":[one string per input line, same order], "next": "..."}.`;

/** The Meta model's next steps, kept only if every number is already in the Sabha and nothing is banned. */
export function checkNext(next, sourceText) {
  const s = typeof next === 'string' ? next.trim() : '';
  if (!s || s.length > 320 || FARM_BANNED.test(s)) return null;
  return (s.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => sourceText.includes(n)) ? s : null;
}

export async function phrase(sabha) {
  if (!llmEnabled()) return { ...sabha, phrasing: 'template' };
  const input = { lines: sabha.agents.map((a) => `${a.name}: ${a.line}`),
    decision: { advice: sabha.referee?.advice ?? null, reason: sabha.referee?.reason ?? null, waitDays: sabha.referee?.waitDays ?? null, said: sabha.speech?.text ?? null } };
  const valid = (r) => r && Array.isArray(r.lines) && r.lines.length === sabha.agents.length;
  const started = Date.now();
  let reply = extractJson(await askLLM({ system: SYSTEM, user: JSON.stringify(input), timeoutMs: 15_000 }));
  if (!valid(reply) && Date.now() - started < 4000) {           // fast failure (e.g. a brief rate limit): one retry
    reply = extractJson(await askLLM({ system: SYSTEM, user: JSON.stringify(input), timeoutMs: 12_000 }));
  }
  if (!valid(reply)) {
    return { ...sabha, phrasing: 'template', phrasingNote: lastLLMError ? `LLM unavailable (${lastLLMError})` : 'LLM reply was not usable' };
  }
  const agents = sabha.agents.map((a, i) => {
    const line = String(reply.lines[i]).replace(/^\s*\w+:\s*/, '');
    return keepsNumbers(a.line, line) ? { ...a, line, templateLine: a.line } : a;
  });
  const kept = agents.filter((a, i) => a.line === sabha.agents[i].line).length;
  const next = checkNext(reply.next, JSON.stringify(input));
  return { ...sabha, agents, phrasing: 'llm', phrasedBy: 'Meta AI', ...(next ? { next } : {}),
    ...(kept ? { phrasingNote: `${kept} line(s) kept as template because a number changed` } : {}) };
}
