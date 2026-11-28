import { describe, it, expect } from 'vitest';
import { thunderKm, isDanger, isLightningWord, isThunderWord, warningLine, DANGER_KM } from './thunder.js';

describe('thunder distance', () => {
  it('is seconds × 0.343 km', () => {
    expect(thunderKm(10)).toBeCloseTo(3.43, 2);
    expect(thunderKm(3)).toBeCloseTo(1.03, 2);
    expect(thunderKm(0)).toBe(0);
    expect(thunderKm(-2)).toBe(0);
  });
  it('is dangerous under 8 km', () => {
    expect(DANGER_KM).toBe(8);
    expect(isDanger(7.9)).toBe(true);
    expect(isDanger(8)).toBe(false);
    expect(isDanger(thunderKm(23))).toBe(true); // 7.89 km
    expect(isDanger(thunderKm(24))).toBe(false); // 8.23 km
  });
});

describe('spoken cue words', () => {
  it.each(['bijli', 'Bijli chamki!', 'बिजली', 'વીજળી', 'lightning', 'chamak'])('"%s" starts the count', (t) => {
    expect(isLightningWord(t)).toBe(true);
  });
  it.each(['garja', 'garaj raha hai', 'गरजा', 'गरज', 'thunder', 'ગાજ્યો'])('"%s" stops the count', (t) => {
    expect(isThunderWord(t)).toBe(true);
  });
  it('ignores other speech', () => {
    expect(isLightningWord('baarish')).toBe(false);
    expect(isThunderWord('baarish')).toBe(false);
  });
});

describe('warning line', () => {
  it('speaks the distance and the Hindi warning in Devanagari', () => {
    const l = warningLine(3.43);
    expect(l.text).toBe('Bijli 3.4 km door hai. Turant khet se niklo!');
    expect(l.say).toContain('तुरंत खेत से निकलो');
    expect(l.lang).toBe('hi-IN');
  });
});
