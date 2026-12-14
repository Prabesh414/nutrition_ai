/**
 * The app's icon set: one outline family, drawn inline.
 *
 * Hand-drawn rather than pulled from a library because the project carries no
 * UI dependencies, and because a consistent family matters more than breadth:
 * seven glyphs drawn on one grid with one stroke weight read as a set, where
 * seven emoji never can. Emoji were what these replaced -- they render
 * differently on every platform, cannot take a colour token, and are the one
 * thing that most reliably makes an interface look unconsidered.
 *
 * Every icon here sits on a 24x24 grid, strokes at 1.5, and inherits
 * `currentColor`, so colour and size come from CSS rather than from the
 * markup.
 *
 * All of these are decorative: each one sits beside a visible heading that
 * already says what it means, so they are hidden from assistive technology.
 * An icon that must carry meaning on its own needs a text alternative
 * instead, and does not belong in this file's default.
 */

export type IconProps = {
  /** Pixel size; defaults to the 20px inline size used beside headings. */
  size?: number;
  className?: string;
};

function Svg({ size = 20, className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className ? `ui-icon ${className}` : 'ui-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** A watch: the paired device. */
export const IconWatch = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="6" width="12" height="12" rx="3" />
    <path d="M9 6V3.5A1.5 1.5 0 0 1 10.5 2h3A1.5 1.5 0 0 1 15 3.5V6" />
    <path d="M9 18v2.5A1.5 1.5 0 0 0 10.5 22h3a1.5 1.5 0 0 0 1.5-1.5V18" />
    <path d="M12 9.5V12l1.75 1" />
  </Svg>
);

/** A heart, for heart rate. */
export const IconHeart = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 20s-7-4.35-7-9.5A3.9 3.9 0 0 1 12 7a3.9 3.9 0 0 1 7 3.5c0 5.15-7 9.5-7 9.5Z" />
  </Svg>
);

/** A clock face, for the 24-hour movement dial. */
export const IconClock = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Svg>
);

/** A footprint-ish step mark, for movement totals. */
export const IconActivity = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12h3.5l2.5-7 4 14 2.5-7H21" />
  </Svg>
);

/** A dumbbell, for training sessions. */
export const IconDumbbell = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 9.5v5M5.5 7.5v9M18.5 7.5v9M21.5 9.5v5" />
    <path d="M5.5 12h13" />
  </Svg>
);

/** A rising trend line, for the history chart. */
export const IconTrend = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 17l5.5-5.5 3.5 3.5L21 6" />
    <path d="M15 6h6v6" />
  </Svg>
);

/** A bowl, for what the activity means for eating. */
export const IconBowl = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 11h18a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8Z" />
    <path d="M9 7.5c0-1 1.5-1.5 1.5-3M13.5 7.5c0-1 1.5-1.5 1.5-3" />
  </Svg>
);

/** Moon, for sleep. */
export const IconMoon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
  </Svg>
);

/** Flame, for energy burned. */
export const IconFlame = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 22a6 6 0 0 0 6-6c0-4-3.5-5.5-3-9.5-2 1-3 2.5-3.5 4.5C11 9.5 10 8.5 10 7c-2 1.5-4 4-4 9a6 6 0 0 0 6 6Z" />
  </Svg>
);

/** Route pin-to-pin, for distance. */
export const IconRoute = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <path d="M8.5 18h6a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7h.5" />
  </Svg>
);

/** A person walking, for light activity and walking. */
export const IconWalk = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="13" cy="4" r="1.6" />
    <path d="M11 21l1.5-5.5L10 13l1-5 3 2 2.5 1" />
    <path d="M10 8l-2.5 2.5L6 14" />
    <path d="M12.5 15.5L15 19l1 2" />
  </Svg>
);

/** A seated figure, for resting. */
export const IconRest = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="4.5" r="1.6" />
    <path d="M7.5 8h3l1.5 5h4" />
    <path d="M10.5 13v4h5" />
    <path d="M6 20v-4" />
  </Svg>
);

/** Circular arrow, for sync. */
export const IconSync = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 0 0-13.7-5.3L3 9" />
    <path d="M3 4v5h5" />
    <path d="M4 13a8 8 0 0 0 13.7 5.3L21 15" />
    <path d="M21 20v-5h-5" />
  </Svg>
);

/** Arrow pointing right, for "go to". */
export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12h15" />
    <path d="M13 6l6 6-6 6" />
  </Svg>
);

/**
 * The glyph for an activity state, as a component.
 *
 * Replaces a map of emoji. A watch face, a moon and a dumbbell drawn on one
 * grid at one stroke weight read as a family; the emoji they replaced were
 * five unrelated illustrations in five different styles, rendered by
 * whichever font the operating system happened to pick.
 */
export function StateIcon({ state, size }: { state: string; size?: number }) {
  switch (state) {
    case 'sleep': return <IconMoon size={size} />;
    case 'rest': return <IconRest size={size} />;
    case 'light': return <IconWalk size={size} />;
    case 'walk': return <IconRoute size={size} />;
    case 'workout': return <IconDumbbell size={size} />;
    default: return <IconActivity size={size} />;
  }
}
