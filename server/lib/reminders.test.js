import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { whenFrom, whenLabel, schedule, dueReminders, markReminder, remindersFor, listReminders, resetReminders } from './reminders.js';

beforeEach(() => resetReminders());
// 13 Dec 2026, 11:00 in India
const NOW = new Date('2026-12-13T05:30:00Z');
const ist = (iso) => new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 16);

test('when a farmer asks to be called: parso subah, kal shaam 5 baje, 3 din baad, and a default of tomorrow 8 AM', () => {
  assert.equal(ist(whenFrom('parso subah yaad dilana', NOW).at), '2026-12-15T08:00');
  assert.equal(ist(whenFrom('kal shaam 5 baje call karna', NOW).at), '2026-12-14T17:00');
  assert.equal(ist(whenFrom('3 din baad phone karna', NOW).at), '2026-12-16T08:00');
  assert.equal(ist(whenFrom('yaad dila dena', NOW).at), '2026-12-14T08:00');
  assert.equal(ist(whenFrom('aaj subah yaad dilana', NOW).at), '2026-12-14T08:00');      // the morning is gone: tomorrow
  assert.equal(whenLabel({ days: 2, hour: 8 }), 'parso subah 8 baje');
  assert.equal(whenLabel({ days: 1, hour: 17 }, 'en'), 'tomorrow at 5 in the evening');
});

test('a call-back is kept, comes due, and is marked; the list never shows the number', () => {
  const r = schedule({ num: '9876543210', at: '2026-12-15T02:30:00.000Z', what: 'spray' });
  assert.equal(remindersFor('9876543210').length, 1);
  assert.equal(dueReminders(new Date('2026-12-15T02:00:00Z')).length, 0);
  assert.equal(dueReminders(new Date('2026-12-15T02:31:00Z')).length, 1);
  markReminder(r.id, 'called');
  assert.equal(remindersFor('9876543210').length, 0);
  assert.ok(!JSON.stringify(listReminders()).includes('9876543210'));
});
