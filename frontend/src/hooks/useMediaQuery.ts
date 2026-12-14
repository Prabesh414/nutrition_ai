import { useEffect, useState } from 'react';

/**
 * Subscribes to a CSS media query.
 *
 * Used where a layout change is not expressible in CSS alone — a radial dial
 * and a bar chart are different SVG geometry, not two stylings of one shape.
 * Anything CSS can handle stays in CSS; this is for the cases it cannot.
 *
 * Reads the match synchronously on first render so the correct chart paints
 * immediately. Rendering the desktop version and swapping after mount causes
 * a visible flash and a layout shift on every phone load.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const list = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);

    setMatches(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/** Phone-width breakpoint. Matches the `560px` used across the stylesheet. */
export const PHONE_QUERY = '(max-width: 560px)';
