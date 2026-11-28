// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { parseHash, useRoute, navigate } from './router.js';

afterEach(() => { window.location.hash = ''; });

describe('router', () => {
  it('parses known routes and falls back to the story page', () => {
    expect(parseHash('')).toBe('/');
    expect(parseHash('#/')).toBe('/');
    expect(parseHash('#/how')).toBe('/how');
    expect(parseHash('#/console')).toBe('/console');
    expect(parseHash('#/nope')).toBe('/');
    expect(parseHash('#main')).toBe('/');
  });

  it('follows hash changes', () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current).toBe('/');
    act(() => {
      navigate('/evidence');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(result.current).toBe('/evidence');
  });
});
