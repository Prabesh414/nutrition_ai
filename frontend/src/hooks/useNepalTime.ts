import { useEffect, useState } from 'react';

/** Nepal Standard Time. UTC+05:45 — one of the few :45 offsets in use. */
export const NEPAL_TIME_ZONE = 'Asia/Kathmandu';

export interface NepalTime {
  hours: number;
  minutes: number;
  seconds: number;
  /** HH:MM:SS, zero-padded. */
  label: string;
  /** Hours since midnight as a fraction, for placing a hand on a 24h dial. */
  fractionalHours: number;
}

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: NEPAL_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/**
 * Reads the wall clock in Kathmandu, whatever zone the viewer is in.
 *
 * Derived through `Intl` rather than by adding an offset to UTC. Nepal is
 * UTC+05:45, and hand-rolling a 345-minute shift is both easy to get wrong
 * and wrong the moment any rule changes; the platform's own tz database is
 * the thing that stays correct.
 */
export function nepalTimeNow(at: Date = new Date()): NepalTime {
  const parts = formatter.formatToParts(at);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');

  // 24:00:00 is how some engines render midnight; normalise it to 0.
  const hours = read('hour') % 24;
  const minutes = read('minute');
  const seconds = read('second');

  return {
    hours,
    minutes,
    seconds,
    label: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
    fractionalHours: hours + minutes / 60 + seconds / 3600,
  };
}

/**
 * The current Nepal time, ticking once a second.
 *
 * Pass `active: false` where the clock is showing a past day: a hand marking
 * "now" on a day that has already finished is noise, and so is a timer that
 * keeps firing for it.
 */
export function useNepalTime(active = true): NepalTime | null {
  const [now, setNow] = useState<NepalTime | null>(() => (active ? nepalTimeNow() : null));

  useEffect(() => {
    if (!active) {
      setNow(null);
      return;
    }
    setNow(nepalTimeNow());
    const id = window.setInterval(() => setNow(nepalTimeNow()), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  return now;
}
