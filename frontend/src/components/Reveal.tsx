import type { ElementType, ReactNode } from 'react';

import { useScrollReveal } from '../hooks/useScrollReveal';

type RevealVariant = 'up' | 'sm' | 'scale';

interface RevealProps {
  children: ReactNode;
  /** Position in a staggered group; siblings should pass 0, 1, 2… */
  index?: number;
  /** `up` travels 24px, `sm` 14px for denser groups, `scale` grows from 97%. */
  variant?: RevealVariant;
  /** Element to render. Use `section`/`li` where that is the correct semantics. */
  as?: ElementType;
  className?: string;
}

/**
 * Wraps content in a scroll-triggered fade-up.
 *
 * Wrap *sections and cards*, not every leaf element. Animating everything that
 * moves is the fastest way to make a page feel busy and slow, and it buries
 * the one or two transitions that actually carry meaning.
 *
 * Renders a real element rather than cloning its child, so it works with any
 * component without assumptions about ref forwarding.
 */
export function Reveal({
  children,
  index = 0,
  variant = 'up',
  as: Tag = 'div',
  className,
}: RevealProps) {
  const ref = useScrollReveal<HTMLDivElement>({ index });

  return (
    <Tag ref={ref} data-reveal={variant === 'up' ? '' : variant} className={className}>
      {children}
    </Tag>
  );
}
