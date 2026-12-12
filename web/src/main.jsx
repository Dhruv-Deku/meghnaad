import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource-variable/noto-sans-devanagari/wght.css';
import '@fontsource-variable/noto-sans-gujarati/wght.css';
import './styles.css';
import './pages.css';
import './stage.css';

// Phone pages (#/r, #/judge, #/vote) and the printable gauge scale (#/gauge) load only their own small bundle, not the 3D console: a farmer on 2G
// or a judge on hall Wi-Fi gets a page in seconds.
const PHONE_ROUTES = { '#/r': 'field', '#/judge': 'judge', '#/vote': 'vote', '#/gauge': 'gauge', '#/doctor': 'doctor' };
const phoneKind = () => PHONE_ROUTES[window.location.hash.split('?')[0]];
const kind = phoneKind();
window.addEventListener('hashchange', () => { if (phoneKind() !== kind) window.location.reload(); });

const root = createRoot(document.getElementById('root'));
// #/speechtest: the real-speech test page (its own small bundle too).
const speechTest = window.location.hash.split('?')[0] === '#/speechtest';
// #/call: the phone line on the big screen (its own small bundle).
const liveCall = window.location.hash.split('?')[0] === '#/call';
const page = liveCall
  ? import('./LiveCallPage.jsx').then(({ default: LiveCallPage }) => <LiveCallPage />)
  : speechTest
  ? import('./SpeechTestPage.jsx').then(({ default: SpeechTestPage }) => <SpeechTestPage />)
  : kind
    ? import('./PhonePage.jsx').then(({ default: PhonePage }) => <PhonePage kind={kind} />)
    : import('./App.jsx').then(({ default: App }) => <App />);
page.then((el) => root.render(<StrictMode>{el}</StrictMode>));
