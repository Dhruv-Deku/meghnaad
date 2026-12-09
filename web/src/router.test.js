// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { parsePath, parseAnchor, fromHashRoute, useRoute, useSection, navigate } from './router.js';

afterEach(() => { window.history.replaceState(null, '', '/'); });

describe('router', () => {
  it('parses known paths and falls back to the story page', () => {
    expect(parsePath('')).toBe('/');
    expect(parsePath('/')).toBe('/');
    expect(parsePath('/how')).toBe('/how');
    expect(parsePath('/how/')).toBe('/how');
    expect(parsePath('/how/index.html')).toBe('/how');
    expect(parsePath('/index.html')).toBe('/');
    expect(parsePath('/console')).toBe('/console');
    expect(parsePath('/nope')).toBe('/');
  });

  it('reads a section from the anchor, never from a hash route', () => {
    expect(parseAnchor('#sources')).toBe('sources');
    expect(parseAnchor('')).toBe(null);
    expect(parseAnchor('#/how')).toBe(null);
  });

  it('rewrites old hash routes to paths', () => {
    expect(fromHashRoute('#/how/sources')).toBe('/how#sources');
    expect(fromHashRoute('#/console')).toBe('/console');
    expect(fromHashRoute('#/')).toBe('/');
    expect(fromHashRoute('#/nope')).toBe(null);
    expect(fromHashRoute('#main')).toBe(null);
  });

  it('follows navigation and the back button', () => {
    const { result } = renderHook(() => useRoute());
    const sec = renderHook(() => useSection());
    expect(result.current).toBe('/');
    act(() => navigate('/evidence#storm'));
    expect(result.current).toBe('/evidence');
    expect(sec.result.current.id).toBe('storm');
    act(() => {
      window.history.replaceState(null, '', '/how');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(result.current).toBe('/how');
  });

  it('opens an app link in place, without a reload', () => {
    const { result } = renderHook(() => useRoute());
    const a = document.createElement('a');
    a.href = '/proof';
    document.body.append(a);
    act(() => a.click());
    expect(result.current).toBe('/proof');
    expect(window.location.pathname).toBe('/proof');
    a.remove();
  });
});
