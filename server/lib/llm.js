// Optional LLM (Meta Model API, Anthropic-compatible Messages endpoint). Used only to phrase
// sentences and to read messy speech; it never produces the numbers. Every call has a timeout,
// and callers fall back to templates / rules when it returns null.
const DEFAULT_MODEL = 'muse-spark-1.3';

export const llmEnabled = () => Boolean(process.env.LLM_API_KEY);

// Calls per day from this server (LLM_DAILY_LIMIT, default 300): a public demo link can't run up the bill.
let day = '', used = 0;
export function llmQuota() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  const limit = Number(process.env.LLM_DAILY_LIMIT) || 300;
  return { used, limit, left: Math.max(0, limit - used) };
}

/** Why the most recent call returned null (for honest diagnostics in API responses). */
export let lastLLMError = null;

/** Returns the reply text, or null on no key, timeout or any error. */
export async function askLLM({ system, user, maxTokens = 2000, timeoutMs = 10_000 }) {
  const key = process.env.LLM_API_KEY;
  if (!key) return null;
  if (llmQuota().left <= 0) { lastLLMError = 'daily LLM limit reached'; return null; }
  used += 1;
  const base = (process.env.LLM_BASE_URL || 'https://api.meta.ai').replace(/\/$/, '');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  lastLLMError = null;
  try {
    const res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, authorization: `Bearer ${key}`, 'anthropic-version': '2023-06-01' },
      // Meta's endpoint rejects betas/fallbacks and 'minimal' effort; the model always reasons first,
      // so max_tokens must leave room for thinking (2000).
      body: JSON.stringify({ model: process.env.LLM_MODEL || DEFAULT_MODEL, max_tokens: maxTokens, output_config: { effort: 'low' },
        system, messages: [{ role: 'user', content: user }] }),
    });
    if (!res.ok) { lastLLMError = `HTTP ${res.status}`; return null; }
    const j = await res.json();
    return (j.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim() || null;
  } catch (e) {
    lastLLMError = e.name === 'AbortError' ? `timeout after ${timeoutMs} ms` : e.message;
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Pulls the first JSON object out of a reply (models sometimes wrap it in prose or fences). */
export function extractJson(text) {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** True when every number in `original` still appears in `rewritten` (the LLM may not change numbers). */
export function keepsNumbers(original, rewritten) {
  const nums = (s) => (String(s).match(/\d+(?:\.\d+)?/g) ?? []);
  const after = new Set(nums(rewritten));
  return nums(original).every((n) => after.has(n));
}
