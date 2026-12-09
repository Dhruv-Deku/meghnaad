// GSAP for the page curtain and the console's panels, and plain objects that hand progress to the 3D scenes.
// The story pages scroll natively: no smooth-scroll library, nothing pinned (the kit's motion runs there).
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export { gsap, ScrollTrigger, useGSAP };

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Read by three.js every frame; written by ScrollTrigger. Not React state, so scrolling never re-renders. */
export const heroProgress = { value: 0 };
export const callProgress = { value: 0 };

export function scrollToTop() {
  window.scrollTo(0, 0);
}
