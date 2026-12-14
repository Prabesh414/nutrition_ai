import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Reveal } from '../components/Reveal';
import { MAX_STAGGER_INDEX, STAGGER_STEP_MS, enableMotion, staggerDelay } from '../hooks/useScrollReveal';

/** Collects observed elements so a test can drive them into view. */
function installObserver() {
  const instances: { callback: IntersectionObserverCallback; elements: Element[] }[] = [];

  class FakeObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = '';
    readonly scrollMargin = '';
    readonly thresholds = [];
    private record: { callback: IntersectionObserverCallback; elements: Element[] };

    constructor(callback: IntersectionObserverCallback) {
      this.record = { callback, elements: [] };
      instances.push(this.record);
    }
    observe(target: Element) { this.record.elements.push(target); }
    unobserve(target: Element) {
      this.record.elements = this.record.elements.filter((el) => el !== target);
    }
    disconnect() { this.record.elements = []; }
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }

  vi.stubGlobal('IntersectionObserver', FakeObserver);

  return {
    instances,
    /** Fires an intersection for everything currently observed. */
    scrollIntoView() {
      for (const record of instances) {
        const entries = record.elements.map(
          (target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry,
        );
        if (entries.length) record.callback(entries, {} as IntersectionObserver);
      }
    },
  };
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

beforeEach(() => {
  document.documentElement.className = '';
  setReducedMotion(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staggerDelay', () => {
  it('steps one interval per sibling', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(3 * STAGGER_STEP_MS);
  });

  it('caps the delay so late items do not feel laggy', () => {
    // Past the cap, a 20th card would wait over a second before appearing,
    // which reads as the page being broken rather than as rhythm.
    expect(staggerDelay(40)).toBe(MAX_STAGGER_INDEX * STAGGER_STEP_MS);
  });
});

describe('enableMotion', () => {
  it('marks the document so the hidden state can apply', () => {
    installObserver();
    enableMotion();
    expect(document.documentElement.classList.contains('js-motion')).toBe(true);
  });

  it('does not hide anything when the user asked for reduced motion', () => {
    installObserver();
    setReducedMotion(true);
    enableMotion();
    // Without `js-motion` the CSS that sets opacity:0 never matches, so the
    // page renders fully visible rather than animating more slowly.
    expect(document.documentElement.classList.contains('js-motion')).toBe(false);
  });

  it('does not hide anything when IntersectionObserver is unavailable', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    enableMotion();
    expect(document.documentElement.classList.contains('js-motion')).toBe(false);
  });
});

describe('Reveal', () => {
  it('renders its content into the DOM before any scroll happens', () => {
    installObserver();
    render(<Reveal>Daily summary</Reveal>);
    // Content must exist and be readable by assistive tech immediately; only
    // its paint is deferred. Hiding it from the DOM would make the reveal a
    // content-availability bug rather than an animation.
    expect(screen.getByText('Daily summary')).toBeTruthy();
  });

  it('reveals once the element scrolls into view', async () => {
    const observer = installObserver();
    render(<Reveal>Hydration</Reveal>);

    const node = screen.getByText('Hydration');
    expect(node.hasAttribute('data-revealed')).toBe(false);

    observer.scrollIntoView();
    await waitFor(() => expect(node.hasAttribute('data-revealed')).toBe(true));
  });

  it('stops observing after revealing, so scrolling back does not re-hide it', async () => {
    const observer = installObserver();
    render(<Reveal>Weight</Reveal>);

    observer.scrollIntoView();
    await waitFor(() => expect(screen.getByText('Weight').hasAttribute('data-revealed')).toBe(true));
    expect(observer.instances[0]?.elements).toHaveLength(0);
  });

  it('applies the staggered delay as a CSS custom property', () => {
    installObserver();
    render(<Reveal index={2}>Activity</Reveal>);

    const node = screen.getByText('Activity');
    expect(node.style.getPropertyValue('--reveal-delay')).toBe(`${2 * STAGGER_STEP_MS}ms`);
  });

  it('reveals immediately under reduced motion, with no delay applied', () => {
    installObserver();
    setReducedMotion(true);
    render(<Reveal index={5}>Coach</Reveal>);

    const node = screen.getByText('Coach');
    expect(node.hasAttribute('data-revealed')).toBe(true);
    expect(node.style.getPropertyValue('--reveal-delay')).toBe('');
  });

  it('reveals immediately when IntersectionObserver is missing', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<Reveal>Fallback</Reveal>);
    // The failure mode this guards: content hidden by CSS with nothing left
    // to un-hide it.
    expect(screen.getByText('Fallback').hasAttribute('data-revealed')).toBe(true);
  });

  it('renders the element type it is told to, preserving semantics', () => {
    installObserver();
    const { container } = render(<Reveal as="section" className="x">Section</Reveal>);
    expect(container.querySelector('section.x')).toBeTruthy();
  });
});
