import { describe, it, expect } from 'vitest';
import { friendlyError } from './errors.js';
import { ApiError } from './api.js';
import { VoiceError } from './voice.js';

describe('friendlyError', () => {
  it('explains a server that did not answer in time', () => {
    const e = new ApiError('/api/report did not answer within 3 s', { path: '/api/report', kind: 'timeout' });
    expect(friendlyError(e)).toBe("The server didn't answer in 3 seconds, so the report wasn't sent. Check that the backend is running.");
  });

  it('explains an unreachable server with the command to start it', () => {
    const e = new ApiError('/api/sabha: Failed to fetch', { path: '/api/sabha', kind: 'network' });
    expect(friendlyError(e)).toBe("Can't reach the server for the Megh Sabha. Start it with: cd server && npm start");
  });

  it('treats a 502 from the dev proxy as an unreachable backend', () => {
    expect(friendlyError(new ApiError('x', { path: '/api/report', status: 502, kind: 'http' })))
      .toBe("Can't reach the server for the report. Start it with: cd server && npm start");
  });

  it('names the HTTP status and what failed', () => {
    expect(friendlyError(new ApiError('x', { path: '/api/timemachine', status: 500, kind: 'http' })))
      .toBe('The server hit an error loading the Time Machine (HTTP 500).');
    expect(friendlyError(new ApiError('x', { path: '/api/reports', status: 404, kind: 'http' })))
      .toBe("The server doesn't serve other farmers' reports yet (HTTP 404).");
    expect(friendlyError(new ApiError('x', { path: '/api/tts', status: 501, kind: 'http' })))
      .toBe("This needs a key that isn't set on the server.");
  });

  it('explains voice problems', () => {
    expect(friendlyError(new VoiceError('MicBlocked', 'm', { fatal: true })))
      .toBe('The microphone is blocked. Allow it from the lock icon in the address bar, or use the keypad.');
    expect(friendlyError(new VoiceError('NoRecognition', 'm', { fatal: true })))
      .toBe('Voice input needs Chrome or Edge. Use the keypad instead.');
  });

  it('falls back to the message, or a generic line', () => {
    expect(friendlyError(new Error('Something odd'))).toBe('Something odd');
    expect(friendlyError(null)).toBe('Something went wrong. Try again.');
  });
});
