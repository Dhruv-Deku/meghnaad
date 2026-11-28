import { describe, it, expect } from 'vitest';
import { isTypingTarget, callKeyAction, consoleKeyAction, formatClock } from './shortcuts.js';

const key = (k, mods = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods });

describe('isTypingTarget', () => {
  it('lets text fields keep their keys, but not sliders or buttons', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('callKeyAction', () => {
  const idle = { phase: 'idle', rainKeysLive: true, inCall: false };
  it('1/2/3 press the rain keys only when they are live', () => {
    expect(callKeyAction(key('2'), idle)).toEqual({ type: 'rain', n: 2 });
    expect(callKeyAction(key('2'), { phase: 'asking', rainKeysLive: false, inCall: true })).toBe(null);
    expect(callKeyAction(key('4'), idle)).toBe(null);
  });
  it('Enter or Space answers only while ringing', () => {
    expect(callKeyAction(key('Enter'), { phase: 'ringing', rainKeysLive: false, inCall: false })).toEqual({ type: 'answer' });
    expect(callKeyAction(key(' '), { phase: 'ringing', rainKeysLive: false, inCall: false })).toEqual({ type: 'answer' });
    expect(callKeyAction(key('Enter'), idle)).toBe(null);
  });
  it('Escape hangs up a ringing or running call', () => {
    expect(callKeyAction(key('Escape'), { phase: 'asking', rainKeysLive: false, inCall: true })).toEqual({ type: 'hangup' });
    expect(callKeyAction(key('Escape'), idle)).toBe(null);
  });
  it('ignores keys with modifiers, so browser shortcuts still work', () => {
    expect(callKeyAction(key('1', { ctrlKey: true }), idle)).toBe(null);
  });
});

describe('consoleKeyAction', () => {
  it('maps T, H, ? and Escape', () => {
    expect(consoleKeyAction(key('t'), { tab: 'map', helpOpen: false })).toBe('tm');
    expect(consoleKeyAction(key('H'), { tab: 'map', helpOpen: false })).toBe('thunder');
    expect(consoleKeyAction(key('?'), { tab: 'map', helpOpen: false })).toBe('help');
    expect(consoleKeyAction(key('p'), { tab: 'map', helpOpen: false })).toBe('toggle-phone');
    expect(consoleKeyAction(key('M'), { tab: 'map', helpOpen: false })).toBe('toggle-sabha');
    expect(consoleKeyAction(key('Escape'), { tab: 'tm', helpOpen: false })).toBe('close-sheet');
    expect(consoleKeyAction(key('Escape'), { tab: 'tm', helpOpen: true })).toBe('close-help');
    expect(consoleKeyAction(key('Escape'), { tab: 'map', helpOpen: false })).toBe(null);
    expect(consoleKeyAction(key('t', { metaKey: true }), { tab: 'map', helpOpen: false })).toBe(null);
  });
});

describe('formatClock', () => {
  it('formats elapsed call time', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(7400)).toBe('0:07');
    expect(formatClock(102000)).toBe('1:42');
    expect(formatClock(725000)).toBe('12:05');
    expect(formatClock(-5)).toBe('0:00');
  });
});
