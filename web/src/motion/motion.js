// Scroll motion: Lenis smooth scrolling driven by GSAP's ticker, ScrollTrigger kept in sync,
// SplitText line reveals for headings, and plain objects that hand scroll progress to the 3D scenes.
import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);

export { gsap, ScrollTrigger, SplitText, useGSAP };

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Read by three.js every frame; written by ScrollTrigger. Not React state, so scrolling never re-renders. */
export const heroProgress = { value: 0 };
export const callProgress = { value: 0 };

/** Smooth scrolling on the story pages only; the console keeps native scroll for the map and call log. */
export function useSmoothScroll(enabled) {
  useEffect(() => {
    if (!enabled || reducedMotion()) return undefined;
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (t) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    window.__lenis = lenis;
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      delete window.__lenis;
    };
  }, [enabled]);
}

export function scrollToTop() {
  if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true });
  window.scrollTo(0, 0);
}

/**
 * Headings marked data-reveal rise line by line from behind a mask the first time they enter the screen.
 * Call inside a useGSAP scope.
 */
export function revealHeadings(scope) {
  if (reducedMotion()) return;
  scope.querySelectorAll('[data-reveal]').forEach((el) => {
    SplitText.create(el, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      onSplit: (self) => gsap.from(self.lines, {
        yPercent: 115,
        duration: 1.05,
        ease: 'expo.out',
        stagger: 0.09,
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      }),
    });
  });
}
