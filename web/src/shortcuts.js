// Keyboard shortcuts for the console, kept pure so they can be tested.

/** True when the key press belongs to a text field, select or editable element, not to a shortcut. */
export function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') return !['range', 'checkbox', 'radio', 'button'].includes((el.type || '').toLowerCase());
  return Boolean(el.isContentEditable);
}

const hasModifier = (e) => e.metaKey || e.ctrlKey || e.altKey;

/**
 * The phone's keys. 1/2/3 press the rain keys when they are live (idle, finished, keypad fallback);
 * Enter or Space answers a ringing call; Escape hangs up a ringing or running call.
 */
export function callKeyAction(e, { phase, rainKeysLive, inCall }) {
  if (hasModifier(e)) return null;
  if (['1', '2', '3'].includes(e.key) && rainKeysLive) return { type: 'rain', n: Number(e.key) };
  if ((e.key === 'Enter' || e.key === ' ') && phase === 'ringing') return { type: 'answer' };
  if (e.key === 'Escape' && (phase === 'ringing' || inCall)) return { type: 'hangup' };
  return null;
}

/** The console's tools: T the Time Machine, H the thunder counter, P the phone, M the Megh Sabha, ? the help card, Escape closes a sheet. */
export function consoleKeyAction(e, { tab, helpOpen }) {
  if (hasModifier(e)) return null;
  const k = e.key.toLowerCase();
  if (k === 'escape' && helpOpen) return 'close-help';
  if (k === 'escape' && tab !== 'map') return 'close-sheet';
  if (k === 't') return 'tm';
  if (k === 'h') return 'thunder';
  if (k === 'd') return 'data';
  if (k === 'p') return 'toggle-phone';
  if (k === 'm') return 'toggle-sabha';
  if (e.key === '?') return 'help';
  return null;
}

/** 0:07, 1:42, 12:05 */
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const SHORTCUTS = [
  ['Enter', 'Answer when MEGHNAAD calls (Watch the demo)'],
  ['Esc', 'Hang up, or close an open sheet'],
  ['T', 'Open or close the Time Machine'],
  ['H', 'Open or close the thunder counter'],
  ['D', 'Open or close the Data desk'],
  ['P', 'Show or hide the phone'],
  ['M', 'Show or hide the Megh Sabha'],
  ['?', 'Show or hide these shortcuts'],
];
