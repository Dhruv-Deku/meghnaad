// Path routes (/how, /console) with a section as a plain anchor (/how#sources). Express and Vite both answer any
// path with index.html, so a reload or a shared link opens the right page. Old hash links (#/how/sources) still
// work: they are rewritten to their path on load.
import { useEffect, useState } from 'react';

export const ROUTES = [
  { path: '/', label: 'Story' },
  { path: '/how', label: 'Method' },
  { path: '/evidence', label: 'Evidence' },
  { path: '/proof', label: 'Proof' },
  { path: '/console', label: 'Live console' },
];

const EVENT = 'meghnaad:route';
const known = (p) => ROUTES.some((r) => r.path === p);
// '/how/', '/how/index.html' (a static host serving the route's own page) and '/how' are one page
const clean = (pathname) => String(pathname || '/').replace(/\/index\.html$/, '').replace(/\/+$/, '') || '/';

/** The page for a path ('/how/' and '/how' are one page; anything unknown is the story page). */
export function parsePath(pathname) {
  const p = clean(pathname);
  return known(p) ? p : '/';
}

/** The section in an anchor ('#sources' -> 'sources'), or null. A hash route is no section. */
export function parseAnchor(hash) {
  const m = /^#([a-z][a-z0-9-]*)$/.exec(String(hash || ''));
  return m ? m[1] : null;
}

/** An old hash route (#/how/sources) as its path and anchor ('/how#sources'), or null. */
export function fromHashRoute(hash) {
  const m = /^#(\/[a-z]*)(?:\/([a-z0-9-]+))?\/?$/.exec(String(hash || ''));
  if (!m || !known(m[1])) return null;
  return m[1] + (m[2] ? `#${m[2]}` : '');
}

function upgradeHashRoute() {
  const to = typeof window !== 'undefined' && fromHashRoute(window.location.hash);
  if (to) window.history.replaceState(null, '', to);
}

const tell = () => window.dispatchEvent(new Event(EVENT));

/** Go to a page (and an optional anchor) without reloading. */
export function navigate(to) {
  const u = new URL(to, window.location.href);
  if (u.pathname + u.hash === window.location.pathname + window.location.hash) return;
  window.history.pushState(null, '', u.pathname + u.hash);
  tell();
}

// One listener for the whole app: a click on a link to one of the app's own pages changes the page in place.
if (typeof window !== 'undefined' && !window.__meghnaadLinks) {
  window.__meghnaadLinks = true;
  upgradeHashRoute();
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a || a.target || a.hasAttribute('download')) return;
    const u = new URL(a.href, window.location.href);
    if (u.origin !== window.location.origin || !known(clean(u.pathname))) return;
    if (clean(u.pathname) === clean(window.location.pathname) && u.hash) return; // an anchor on this page: the browser scrolls
    e.preventDefault();
    navigate(u.pathname + u.hash);
  });
  window.addEventListener('popstate', tell);
}

export function useRoute() {
  const [route, setRoute] = useState(() => parsePath(window.location.pathname));
  useEffect(() => {
    const on = () => setRoute(parsePath(window.location.pathname));
    window.addEventListener(EVENT, on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('popstate', on); };
  }, []);
  return route;
}

/** The anchor of the page, updated whenever the page changes (a link to a section of another page). */
export function useSection() {
  const [section, setSection] = useState(() => ({ id: parseAnchor(window.location.hash), at: Date.now() }));
  useEffect(() => {
    const on = () => setSection({ id: parseAnchor(window.location.hash), at: Date.now() });
    window.addEventListener(EVENT, on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('popstate', on); };
  }, []);
  return section;
}
