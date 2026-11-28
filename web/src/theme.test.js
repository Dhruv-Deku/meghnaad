// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { initialTheme, useTheme, THEME_KEY } from './theme.js';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.unstubAllGlobals();
});

describe('theme', () => {
  it('follows the system setting on a first visit', () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('dark') }));
    expect(initialTheme()).toBe('dark');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(initialTheme()).toBe('light');
  });

  it('prefers a saved choice over the system setting', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    localStorage.setItem(THEME_KEY, 'light');
    expect(initialTheme()).toBe('light');
  });

  it('toggles, sets data-theme and remembers the choice', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('light');
    act(() => result.current[1]());
    expect(result.current[0]).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });
});
