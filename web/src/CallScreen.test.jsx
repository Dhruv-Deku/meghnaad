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
vi.mock('./api.js', () => ({
  postReport: vi.fn(() => Promise.resolve(reportMissed)),
  postAsk: vi.fn(() => Promise.resolve({ intent: 'forecast', speech: { text: 'Ramesh bhai, kal baarish ki ummeed kam hai.' } })),
  isMockOff: () => false,
}));
const { listen } = await import('./voice.js');
const { postAsk } = await import('./api.js');
const { default: CallScreen } = await import('./CallScreen.jsx');

afterEach(cleanup);
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });

const renderPhone = () => render(<CallScreen date="2015-06-25" onReport={() => {}} onConfirmed={() => {}} onToast={() => {}} onCaption={() => {}} onPhase={() => {}} />);

describe('CallScreen is a plain chat', () => {
  it('has no 1 / 2 / 3 keys, only a message box and a mic', () => {
    renderPhone();
    expect(screen.queryByRole('button', { name: /^2 tez/ })).toBeNull();
    expect(document.querySelector('#typed-answer')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Speak' })).toBeTruthy();
  });

  it('a typed message goes to /api/ask and the answer appears in the chat', async () => {
    renderPhone();
    fireEvent.change(document.querySelector('#typed-answer'), { target: { value: 'kal baarish hogi kya?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await flush();
    expect(postAsk).toHaveBeenCalledWith(expect.objectContaining({ text: 'kal baarish hogi kya?', date: '2015-06-25' }), undefined);
    const lines = [...document.querySelectorAll('.ph-line p')].map((p) => p.textContent);
    expect(lines[0]).toBe('kal baarish hogi kya?');
    expect(lines[1]).toMatch(/ummeed kam hai\. Aur kuch poochna hai\?/);
  });
});

describe('CallScreen when the browser cannot listen', () => {
  it('tapping the mic says why and keeps the message box (no keypad)', async () => {
    renderPhone();
    fireEvent.click(screen.getByRole('button', { name: 'Speak' }));
    await flush();
    expect(listen).toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/can't hear you here.*speech service/);
    expect(document.querySelector('#typed-answer')).toBeTruthy();
    expect(document.querySelector('.ph-pad')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try the microphone again' })).toBeTruthy();
  });
});
