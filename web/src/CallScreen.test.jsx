// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import reportMissed from './mock/report-missed.json';

vi.mock('./voice.js', async () => {
  const { VoiceError } = await vi.importActual('./voice.js');
  return {
    VoiceError,
    LISTEN_CAP_MS: 15000,
    speak: vi.fn(() => Promise.resolve()),
    stopSpeaking: vi.fn(),
    listen: vi.fn(() => Promise.reject(new VoiceError('Unavailable', "The browser couldn't reach its speech service (it needs the internet).", { fatal: true }))),
  };
});
vi.mock('./api.js', () => ({ postReport: vi.fn(() => Promise.resolve(reportMissed)), isMockOff: () => false }));
const { listen } = await import('./voice.js');
const { default: CallScreen } = await import('./CallScreen.jsx');

afterEach(cleanup);
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });

describe('CallScreen when the browser cannot listen', () => {
  it('stays on the question, says why, and opens typing (no re-ask, no keypad)', async () => {
    render(<CallScreen date="2015-06-25" onReport={() => {}} onConfirmed={() => {}} onToast={() => {}} onCaption={() => {}} onPhase={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^2 tez/ }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await flush();
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); }); // the 0.3 s gap before listening
    await flush();
    expect(listen).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('.ph-line.is-meghnaad')).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toMatch(/can't hear you here.*speech service/);
    expect(document.querySelector('#typed-answer')).toBeTruthy();
    expect(document.querySelector('.ph-pad.is-fallback')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try the microphone again' })).toBeTruthy();
  });
});
