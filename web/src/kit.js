// The kit's own scripts (public/assets/kit) run as plain modules, loaded on the story pages only. A page calls
// useKit() after it mounts so the hero entrance, the hover layer, the hero's chat loop and the dealt moment
// find its markup. The console never loads them.
import { useEffect } from 'react';

const BASE = '/assets/kit/';
let motion = null;
let layout = null;
let moments = null;
let effects = null;

const load = (path) => import(/* @vite-ignore */ `${BASE}${path}`);

export function setKitEnabled(on) {
  document.querySelectorAll('[data-kit]').forEach((el) => {
    el.disabled = !on;
    el.media = on ? 'all' : 'not all';
  });
}

/** Runs the kit over a page once it is in the DOM. */
export function useKit(rootRef) {
  useEffect(() => {
    let alive = true;
    window.__momentsManual = true;
    motion ??= load('motion/motion.js');
    layout ??= load('layout/layout.js');
    moments ??= load('moments/moments.js');
    // the painted grounds ([data-fx], e.g. the home hero's monsoon sky): only pages that have one load them
    const root = rootRef.current;
    if (root?.querySelector('[data-fx]')) effects ??= load('effects/fx.js');
    Promise.all([motion, layout, moments, root?.querySelector('[data-fx]') ? effects : null]).then(([m, l, mo, fx]) => {
      if (!alive || !root || root.dataset.kitDone) return;
      root.dataset.kitDone = '1'; // once per page: a second pass would start the loops twice
      m.default?.refresh?.();
      l.default?.init?.();
      root.querySelectorAll('[data-moment]').forEach((el) => mo.mount(el));
      fx?.default?.mountAll(root);
    }).catch((e) => console.warn('kit scripts did not load:', e.message));
    return () => {
      alive = false;
      // destroy a moment only once its page has really left the DOM (StrictMode re-runs effects in place)
      const els = root ? [...root.querySelectorAll('[data-moment]')] : [];
      const grounds = root ? [...root.querySelectorAll('[data-fx]')] : [];
      setTimeout(() => {
        els.forEach((el) => { if (!el.isConnected) el.__moment?.destroy?.(); });
        grounds.forEach((el) => { if (!el.isConnected) el.__fx?.destroy?.(); }); // frees its WebGL context
      }, 0);
    };
  }, [rootRef]);
}
