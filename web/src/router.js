// Hash routes (#/how), so any static server, including Express serving web/dist, opens every page with
// no fallback rule, and a reload on any page works.
import { useEffect, useState } from 'react';

export const ROUTES = [
  { path: '/', label: 'Story' },
  { path: '/how', label: 'How it decides' },
  { path: '/evidence', label: 'Evidence' },
  { path: '/proof', label: 'Proof' },
  { path: '/console', label: 'Live console' },
];

export function parseHash(hash) {
  const p = String(hash || '').replace(/^#/, '') || '/';
  return ROUTES.some((r) => r.path === p) ? p : '/';
}

export function navigate(path) {
  if (parseHash(window.location.hash) !== path || !window.location.hash) window.location.hash = path;
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
