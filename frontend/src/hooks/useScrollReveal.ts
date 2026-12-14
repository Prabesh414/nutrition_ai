import { useEffect, useRef } from 'react';

/**
 * Scroll-triggered reveal, built on IntersectionObserver.
 *
 * The native equivalent of a scroll-trigger plugin: no animation library is
 * installed in this project, and a fade-up does not justify adding one.
 *
 * Four decisions worth stating, because each one is a failure mode avoided:
 *
 * 1. **Content is visible unless this hook proves otherwise.** The hidden
 *    state in CSS is gated on `.js-motion`, set here at module load. If the
 *    bundle fails, IntersectionObserver is missing, or this hook never runs,
 *    nothing is hidden. Scroll animations that hide content permanently when
 *    their trigger misfires are the classic way this pattern breaks.
 *
 * 2. **Reveals are one-shot.** The observer disconnects the element after it
 *    appears. Re-hiding on scroll-up makes a page feel unstable and means a
 *    user who scrolls back cannot re-read what they just saw.
 *
 * 3. **Reduced motion is honoured before anything is hidden**, not by
 *    animating more slowly. Elements are marked revealed on mount.
 *
 * 4. **Anything already on screen is revealed immediately.** Above-the-fold
 *    content must not wait for a scroll that may never come.
 */

/** Viewport margin at which an element counts as entering: 12% up from the bottom. */
const REVEAL_ROOT_MARGIN = '0px 0px -12% 0px';

/** Milliseconds between staggered siblings; mirrors `--stagger-step`. */
export const STAGGER_STEP_MS = 60;

/**
 * Cap on staggered items. Past roughly eight, the last element's delay is long
 * enough that it reads as lag rather than rhythm, so later items share the
 * final delay instead of accumulating one.
 */
export const MAX_STAGGER_INDEX = 8;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function motionSupported(): boolean {
  return typeof window !== 'undefined' && typeof IntersectionObserver === 'function';
}

/**
 * Marks the document as able to animate. Until this runs, the CSS that hides
 * un-revealed elements does not apply at all.
 */
export function enableMotion(): void {
  if (typeof document === 'undefined') return;
  if (!motionSupported() || prefersReducedMotion()) return;
  document.documentElement.classList.add('js-motion');
}

/** Delay for the nth sibling in a staggered group, in milliseconds. */
export function staggerDelay(index: number): number {
  return Math.min(index, MAX_STAGGER_INDEX) * STAGGER_STEP_MS;
}

interface ScrollRevealOptions {
  /** Position in a staggered group. Omit for an unstaggered element. */
  index?: number;
  /** Set false to leave an element permanently revealed (e.g. while loading). */
  enabled?: boolean;
}

/**
 * Returns a ref to attach to the element that should reveal.
 *
 * ```tsx
 * const ref = useScrollReveal({ index: 2 });
 * return <div ref={ref} data-reveal>…</div>;
 * ```
 */
export function useScrollReveal<T extends HTMLElement = HTMLDivElement>({
  index = 0,
  enabled = true,
}: ScrollRevealOptions = {}) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const reveal = () => element.setAttribute('data-revealed', '');

    if (!enabled || !motionSupported() || prefersReducedMotion()) {
      reveal();
      return;
    }

    element.style.setProperty('--reveal-delay', `${staggerDelay(index)}ms`);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal();
          // One-shot: stop watching as soon as it has appeared.
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: REVEAL_ROOT_MARGIN, threshold: 0.01 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [index, enabled]);

  return ref;
}
