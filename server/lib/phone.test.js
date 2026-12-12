import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { cleanNumber, inbound, pendingSms, ackSms, resetPhones, setGroupMs, phoneStatus } from './phone.js';
import { realReports } from './reports.js';

const NUM = '+91 98765 43210';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lastSms = () => pendingSms().at(-1)?.text ?? '';

beforeEach(() => { resetPhones(); setGroupMs(60); });

test('+91, 0-prefixed and plain numbers are one number; junk is refused', () => {
  assert.equal(cleanNumber('+91 98765 43210'), '9876543210');
  assert.equal(cleanNumber('098765 43210'), '9876543210');
  assert.equal(cleanNumber('9876543210'), '9876543210');
  assert.equal(cleanNumber('abc'), null);
});

test('an unknown caller is asked once for their village; GAON CHITAL registers it', async () => {
  assert.equal((await inbound({ from: NUM, kind: 'missed' })).action, 'asked_to_register');
  assert.match(lastSms(), /GAON/);
  await inbound({ from: NUM, kind: 'missed' });
  assert.equal(pendingSms().length, 1, 'the reminder is not repeated within 10 minutes');
  assert.equal((await inbound({ from: NUM, kind: 'sms', text: 'GAON CHITAL' })).action, 'register');
  assert.match(lastSms(), /Chital/);
  assert.equal(phoneStatus().registered, 1);
});

test('two missed calls make one heavy-rain report on the caller\'s village, with an SMS back', async () => {
  await inbound({ from: NUM, kind: 'sms', text: 'gaon chital' });
  ackSms(pendingSms().map((m) => m.id));
  await inbound({ from: NUM, kind: 'missed' });
  const r = await inbound({ from: NUM, kind: 'missed' });
  assert.equal(r.count, 2);
  await wait(150);
  assert.match(lastSms(), /Chital mein tez baarish darj/);
  const mine = realReports({ days: 1 }).find((x) => x.channel === 'missed_call');
  assert.ok(mine);
  assert.equal(mine.village, 'Chital');
  assert.match(mine.farmerId, /^phone-[0-9a-f]{10}$/);
  assert.ok(!JSON.stringify(mine).includes('9876543210'), 'the number never reaches a report');
});

test('three missed calls are filed at once as a downpour', async () => {
  await inbound({ from: NUM, kind: 'sms', text: 'GAON CHITAL' });
  for (let i = 0; i < 3; i++) await inbound({ from: NUM, kind: 'missed' });
  assert.match(lastSms(), /moosladhaar baarish darj/);
});

test('an SMS rain report is filed; an emergency SMS gets 108 at once', async () => {
  await inbound({ from: NUM, kind: 'sms', text: 'GAON CHITAL' });
  await inbound({ from: NUM, kind: 'sms', text: 'do ghante tez baarish hui' });
  assert.match(lastSms(), /Chital ki khabar darj: do ghante tez baarish/);
  await inbound({ from: NUM, kind: 'sms', text: 'mere bete ne keetnashak pi liya' });
  assert.match(lastSms(), /108/);
});

test('a Gujarati registration gets Gujarati replies', async () => {
  await inbound({ from: '9000000001', kind: 'sms', text: 'ગામ ચિતલ' });
  assert.match(lastSms(), /નોંધ્યું/);
});

test('acknowledged messages leave the outbox; bad events are refused', async () => {
  await inbound({ from: NUM, kind: 'missed' });
  const ids = pendingSms().map((m) => m.id);
  assert.equal(ackSms(ids).left, 0);
  assert.equal((await inbound({ from: 'x', kind: 'missed' })).status, 400);
  assert.equal((await inbound({ from: NUM, kind: 'fax' })).status, 400);
});

test('a neighbour within 15 km is asked to confirm; one ring turns the report confirmed', async () => {
  const { setConfirmMs } = await import('./phone.js');
  setConfirmMs(5000);
  await inbound({ from: '9111111111', kind: 'sms', text: 'GAON CHITAL' });     // the reporter
  await inbound({ from: '9222222222', kind: 'sms', text: 'GAON CHITAL' });     // the neighbour
  ackSms(pendingSms().map((m) => m.id));
  await inbound({ from: '9111111111', kind: 'sms', text: 'do ghante tez baarish hui' });
  const ask = pendingSms().find((m) => m.to === '9222222222');
  assert.match(ask?.text ?? '', /1 baar = haan/);
  assert.ok(!pendingSms().some((m) => m.to === '9111111111' && /haan/.test(m.text)), 'the reporter is not asked to confirm themselves');
  await inbound({ from: '9222222222', kind: 'missed' });                       // one ring = yes
  await wait(150);
  assert.match(lastSms(), /jawab darj \(haan\)/);
  const r = realReports({ days: 1 }).find((x) => x.channel === 'sms' && x.confirmed);
  assert.ok(r, 'the report is confirmed');
  assert.deepEqual(r.confirms, { yes: 1, no: 0 });
  assert.ok(r.trust >= 0.9);
  assert.ok(!JSON.stringify(r).includes('9222222222'));
});

test('a neighbour can answer by SMS too: "nahi" counts as no', async () => {
  await inbound({ from: '9333333333', kind: 'sms', text: 'GAON CHITAL' });
  await inbound({ from: '9444444444', kind: 'sms', text: 'GAON CHITAL' });
  await inbound({ from: '9333333333', kind: 'sms', text: 'aadha ghanta halki baarish hui' });
  assert.equal((await inbound({ from: '9444444444', kind: 'sms', text: 'nahi' })).action, 'confirmed');
  assert.match(lastSms(), /\(nahi\)/);
});
