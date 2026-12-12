import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { translate, sarvamKey, resetSarvamKey } from './sarvam.js';

const realFetch = globalThis.fetch;
let seen = [];
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });

beforeEach(() => {
  seen = [];
  resetSarvamKey();
  process.env.SARVAM_API_KEY = 'main-key';
  process.env.SARVAM_API_KEY_BACKUP = 'backup-key';
});
afterEach(() => { globalThis.fetch = realFetch; delete process.env.SARVAM_API_KEY; delete process.env.SARVAM_API_KEY_BACKUP; delete process.env.SARVAM_API_KEYS; resetSarvamKey(); });

test('the backup key takes over when the main key is out of credit, and stays in use', async () => {
  globalThis.fetch = async (_url, init) => {
    const k = init.headers['api-subscription-key'];
    seen.push(k);
    return k === 'main-key' ? reply(403, { error: { message: 'no credits' } }) : reply(200, { translated_text: `ok ${seen.length}` });
  };
  assert.equal(await translate(`a ${Date.now()}`, { source: 'en-IN', target: 'hi-IN' }), 'ok 2');
  assert.deepEqual(seen, ['main-key', 'backup-key']);
  assert.equal(sarvamKey(), 'backup');
  await translate(`b ${Date.now()}`, { source: 'en-IN', target: 'hi-IN' });
  assert.deepEqual(seen.slice(2), ['backup-key'], 'the refused key is not asked again');
});

test('a real error (bad request) is not retried with the backup', async () => {
  globalThis.fetch = async (_url, init) => { seen.push(init.headers['api-subscription-key']); return reply(400, { error: { message: 'bad input' } }); };
  await assert.rejects(translate(`c ${Date.now()}`, { source: 'en-IN', target: 'hi-IN' }), /bad input/);
  assert.deepEqual(seen, ['main-key']);
  assert.equal(sarvamKey(), 'main');
});

test('more keys (SARVAM_API_KEYS) take over in turn when the main and backup are both out of credit', async () => {
  process.env.SARVAM_API_KEYS = 'third-key, fourth-key';
  globalThis.fetch = async (_url, init) => {
    const k = init.headers['api-subscription-key'];
    seen.push(k);
    return k === 'fourth-key' ? reply(200, { translated_text: 'ok' }) : reply(402, { error: { message: 'No credits available.' } });
  };
  assert.equal(await translate(`d ${Date.now()}`, { source: 'en-IN', target: 'hi-IN' }), 'ok');
  assert.deepEqual(seen, ['main-key', 'backup-key', 'third-key', 'fourth-key']);
  assert.equal(sarvamKey(), 'key 4');
});
