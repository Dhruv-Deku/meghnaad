// Optional LLM rewrite of the Megh Sabha's on-screen agent lines in plain, warm language. Every number
// must survive unchanged, otherwise the template line is kept. The spoken advice is NEVER rewritten:
// it comes from sourced crop rules, and in testing an LLM rewrite dropped a jeera over-watering
// warning without changing any number. The decision itself is never touched.
import { askLLM, extractJson, keepsNumbers, llmEnabled, lastLLMError } from '../lib/llm.js';

const SYSTEM = `You rewrite short weather-evidence sentences for small farmers in India.
Rules: keep every number exactly as given; never add or drop a number, a fact, a warning or advice;
keep each line under 30 words; plain English a farmer's family member understands.
Reply with JSON only: {"lines":[one string per input line, same order]}.`;

export async function phrase(sabha) {
  if (!llmEnabled()) return { ...sabha, phrasing: 'template' };
  const input = { lines: sabha.agents.map((a) => `${a.name}: ${a.line}`) };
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
  return { ...sabha, agents, phrasing: 'llm', ...(kept ? { phrasingNote: `${kept} line(s) kept as template because a number changed` } : {}) };
}
