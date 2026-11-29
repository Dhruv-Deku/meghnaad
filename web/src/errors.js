// Turns API and voice failures into one plain sentence that says what failed and what to do.
// Used by toasts and inline errors, so no raw "HTTP 500" or stack text ever reaches the screen alone.

const WHAT = {
  '/api/report': { noun: 'the report', verb: "the report wasn't sent", loading: 'sending the report' },
  '/api/sabha': { noun: 'the Megh Sabha', verb: "the Megh Sabha didn't meet", loading: 'asking the Megh Sabha' },
  '/api/reports': { noun: "other farmers' reports", verb: "other farmers' reports didn't load", loading: "loading other farmers' reports" },
  '/api/timemachine': { noun: 'the Time Machine', verb: "the Time Machine didn't load", loading: 'loading the Time Machine' },
  '/api/config': { noun: 'the settings', verb: "the settings didn't load", loading: 'loading the settings' },
};

const what = (path) => WHAT[path] ?? { noun: 'that request', verb: "that request didn't finish", loading: 'that request' };

export function friendlyError(err) {
  if (!err) return 'Something went wrong. Try again.';

  if (err.name === 'VoiceError') {
    if (err.code === 'MicBlocked') return 'MEGHNAAD can\'t hear you: the microphone is blocked. Allow it from the icon in the address bar (and in Windows microphone privacy settings), or type your answers.';
    if (err.code === 'NoRecognition') return 'This browser can\'t listen. Type your answers, or open the site in Chrome.';
    if (err.code === 'Unavailable') return `MEGHNAAD can't hear you here. ${err.message} Type your answers, or try the microphone again.`;
    return err.message || 'Voice input stopped. Try again or use the keypad.';
  }

  if (err.name === 'ApiError') {
    const w = what(err.path);
    if (err.kind === 'timeout') return `The server didn't answer in 3 seconds, so ${w.verb}. Check that the backend is running.`;
    // 502/503/504: the dev proxy (or a gateway) answering because the backend itself is down.
    if (err.kind === 'network' || [502, 503, 504].includes(err.status)) return `Can't reach the server for ${w.noun}. Start it with: cd server && npm start`;
    if (err.status === 501) return "This needs a key that isn't set on the server.";
    if (err.status === 404) return `The server doesn't serve ${w.noun} yet (HTTP 404).`;
    if (err.status) return `The server hit an error ${w.loading} (HTTP ${err.status}).`;
    return `The server sent something unexpected for ${w.noun}.`;
  }

  return err.message || 'Something went wrong. Try again.';
}
