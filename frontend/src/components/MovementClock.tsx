import { useId, useMemo, useRef, useState } from 'react';

import { PHONE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useNepalTime } from '../hooks/useNepalTime';
import { ChartDataTable } from './ChartDataTable';
import { STATE_COLOURS, STATE_NAMES } from './chartPalette';

export interface MovementClockProps {
  hourlySteps: number[];
  hourlyHeartRate: number[];
  hourlyDistanceKm: number[];
  hourlyActiveCalories: number[];
  hourlyState: string[];
  totalSteps: number;
  /** Hour to start on, e.g. the current hour when viewing today. */
  initialHour?: number | null;
  /** Run the hands and the NPT readout. Today only. */
  live?: boolean;
}

/* Geometry, in user units of the 360x360 viewBox. A watch face: rim, minute
   track, twelve numerals, then the data rings inside them. */
const C = 180;
const R_RIM = 170;
const R_NUMERAL = 148;
const R_TICK_OUT = 139;
const R_TICK_MINUTE = 133;   // the 60 minute ticks
const R_TICK_HOUR = 125;     // the 12 longer hour ticks
const R_PM_OUT = 117;        // afternoon ring, outside
const R_PM_IN = 94;
const R_AM_OUT = 90;         // morning ring, inside
const R_AM_IN = 67;
const R_HAND_HOUR = 76;
const R_HAND_MIN = 116;
const R_HAND_SEC = 132;
const GAP_DEG = 1.6;

interface HourDatum {
  hour: number;
  steps: number;
  bpm: number;
  km: number;
  kcal: number;
  state: string;
}

/** -90 puts 12 o'clock at the top, as on any watch. */
function polar(angleDeg: number, radius: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [C + radius * Math.cos(rad), C + radius * Math.sin(rad)];
}

/** An annular wedge covering one hour's 30 degrees on the 12-hour face. */
function wedgePath(hour: number, inner: number, outer: number): string {
  const start = (hour % 12) * 30 + GAP_DEG / 2;
  const end = ((hour % 12) + 1) * 30 - GAP_DEG / 2;
  const [x1, y1] = polar(start, inner);
  const [x2, y2] = polar(end, inner);
  const [x3, y3] = polar(end, outer);
  const [x4, y4] = polar(start, outer);
  return `M ${x1} ${y1} A ${inner} ${inner} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${outer} ${outer} 0 0 0 ${x4} ${y4} Z`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const hourLabel = (hour: number) => `${pad2(hour)}:00`;

/** 0 -> "12 AM", 13 -> "1 PM"; how a person says the hour out loud. */
function spokenHour(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
}

/**
 * The day's movement on a watch face.
 *
 * A twelve-hour face with hour, minute and second hands, because that is
 * what reads as a clock. The day's twenty-four hours are carried on two
 * concentric rings -- morning inside, afternoon outside -- which is the
 * standard way to put a whole day on a twelve-hour dial without either
 * halving the data or inventing a face nobody recognises.
 *
 * The hands are live and show Kathmandu time. The centre is a plain pin, as
 * on a real watch: the figures that used to sit there could not fit inside
 * the hole and spilled over the data, and they now have a row beneath the
 * dial where there is room for them.
 *
 * Below `PHONE_QUERY` the dial becomes bars. A watch face at 375px gives
 * each hour wedge too little area to hit, and radial charts are poor on
 * small screens regardless.
 */
export function MovementClock({
  hourlySteps,
  hourlyHeartRate,
  hourlyDistanceKm,
  hourlyActiveCalories,
  hourlyState,
  totalSteps,
  initialHour = null,
  live = false,
}: MovementClockProps) {
  /* Three states, not one.
     `pinned === undefined` means "follow the clock": the dial sits on the
     hour it is now and moves with it, which is what a live watch should do.
     A number pins an hour the reader chose; null is the whole day. Hovering
     previews without pinning, so the pointer leaving restores the live hour
     rather than stranding the dial wherever it last passed. */
  const [pinned, setPinned] = useState<number | null | undefined>(undefined);
  const [hovered, setHovered] = useState<number | null>(null);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const now = useNepalTime(live);
  const headingId = useId();
  const segmentRefs = useRef<(SVGPathElement | HTMLButtonElement | null)[]>([]);

  const hours = useMemo<HourDatum[]>(
    () =>
      Array.from({ length: 24 }, (_, hour) => ({
        hour,
        steps: hourlySteps[hour] ?? 0,
        bpm: hourlyHeartRate[hour] ?? 0,
        km: hourlyDistanceKm[hour] ?? 0,
        kcal: hourlyActiveCalories[hour] ?? 0,
        state: hourlyState[hour] ?? 'rest',
      })),
    [hourlySteps, hourlyHeartRate, hourlyDistanceKm, hourlyActiveCalories, hourlyState],
  );

  const peak = Math.max(1, ...hours.map((h) => h.steps));
  const busiest = hours.reduce((best, h) => (h.steps > best.steps ? h : best), hours[0]!);

  const followed = now ? now.hours : initialHour;
  const resolved = pinned === undefined ? followed : pinned;
  const selected = hovered ?? resolved;
  const active = selected === null || selected === undefined ? null : hours[selected]!;
  const isFollowingClock = pinned === undefined && followed !== null;

  const step = (delta: number) => {
    const from = selected ?? (delta > 0 ? -1 : 0);
    const next = (from + delta + 24) % 24;
    setHovered(null);
    setPinned(next);
    segmentRefs.current[next]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, hour: number) => {
    const moves: Record<string, number> = {
      ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1,
    };
    let next: number | null = null;
    if (event.key in moves) next = (hour + moves[event.key]! + 24) % 24;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 23;
    else if (event.key === 'Escape') { setHovered(null); setPinned(undefined); return; }
    if (next === null) return;
    event.preventDefault();
    setHovered(null);
    setPinned(next);
    segmentRefs.current[next]?.focus();
  };

  const describe = (h: HourDatum) =>
    `${spokenHour(h.hour)}, ${STATE_NAMES[h.state] ?? h.state}, ` +
    `${h.steps.toLocaleString()} steps, ${Math.round(h.kcal)} active calories` +
    (h.bpm > 0 ? `, average ${h.bpm} bpm` : '');

  const detail = (
    <dl className="clock-detail">
      <div>
        <dt>{active ? 'Doing' : 'Busiest hour'}</dt>
        <dd style={active ? { color: STATE_COLOURS[active.state] } : undefined}>
          {active ? (STATE_NAMES[active.state] ?? active.state) : spokenHour(busiest.hour)}
        </dd>
      </div>
      <div>
        <dt>Steps</dt>
        <dd>{(active ? active.steps : totalSteps).toLocaleString()}</dd>
      </div>
      <div>
        <dt>Active</dt>
        <dd>{Math.round(active ? active.kcal : hours.reduce((t, h) => t + h.kcal, 0))}<small>kcal</small></dd>
      </div>
      <div>
        <dt>Distance</dt>
        <dd>{(active ? active.km : hours.reduce((t, h) => t + h.km, 0)).toFixed(2)}<small>km</small></dd>
      </div>
      <div>
        <dt>Avg HR</dt>
        <dd>{active && active.bpm > 0 ? active.bpm : '—'}<small>bpm</small></dd>
      </div>
    </dl>
  );

  const timeNav = (
    <div className="clock-nav">
      <button type="button" className="clock-nav-btn" onClick={() => step(-1)}
        aria-label="Previous hour">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <span className="clock-nav-label">
        {active ? spokenHour(active.hour) : 'Whole day'}
        {isFollowingClock && hovered === null && <span className="clock-nav-auto">now</span>}
      </span>
      <button type="button" className="clock-nav-btn" onClick={() => step(1)}
        aria-label="Next hour">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <button type="button" className="clock-nav-reset" onClick={() => setPinned(null)}
        disabled={pinned === null}>
        Whole day
      </button>
      {live && !isFollowingClock && (
        <button type="button" className="clock-nav-reset"
          onClick={() => { setHovered(null); setPinned(undefined); }}>
          Now
        </button>
      )}
      {now && (
        <span className="clock-now" title="Nepal Standard Time, UTC+05:45">
          <span className="clock-now-dot" />
          NPT {now.label}
        </span>
      )}
    </div>
  );

  if (isPhone) {
    return (
      <div className="movement-clock">
        <p className="sr-only" id={headingId}>
          Movement by hour. Use the arrow keys to move between hours.
        </p>
        <div className="clock-bars" role="radiogroup" aria-labelledby={headingId}>
          <div className="clock-bars-track">
            {hours.map((h) => (
              <button
                key={h.hour} type="button" role="radio"
                aria-checked={selected === h.hour} aria-label={describe(h)}
                tabIndex={selected === h.hour || (selected === null && h.hour === 0) ? 0 : -1}
                ref={(node) => { segmentRefs.current[h.hour] = node; }}
                className={`clock-bar${selected === h.hour ? ' is-selected' : ''}`}
                onClick={() => setPinned(pinned === h.hour ? null : h.hour)}
                onKeyDown={(e) => onKeyDown(e, h.hour)}
              >
                <span className="clock-bar-fill" style={{
                  height: `${Math.max(2, (h.steps / peak) * 100)}%`,
                  backgroundColor: STATE_COLOURS[h.state] ?? '#C9BFAE',
                }} />
              </button>
            ))}
          </div>
          <div className="clock-bars-axis" aria-hidden="true">
            <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span>
          </div>
        </div>
        {detail}
        {timeNav}
        <ClockTable hours={hours} />
      </div>
    );
  }

  const hourAngle = now ? ((now.hours % 12) + now.minutes / 60) * 30 : 0;
  const minuteAngle = now ? (now.minutes + now.seconds / 60) * 6 : 0;
  const secondAngle = now ? now.seconds * 6 : 0;

  return (
    <div className="movement-clock">
      <p className="sr-only" id={headingId}>
        Movement on a twelve-hour clock face. Morning is the inner ring,
        afternoon the outer. Use the arrow keys to move between hours.
      </p>

      <div className="clock-dial-wrap">
        <svg className="clock-dial" viewBox="0 0 360 360" role="radiogroup"
          aria-labelledby={headingId} onMouseLeave={() => setHovered(null)}>

          <circle cx={C} cy={C} r={R_RIM} className="clock-rim" />
          <circle cx={C} cy={C} r={R_RIM - 7} className="clock-rim-inner" />

          {/* Sixty minute ticks, twelve of them long: the thing that most
              makes a dial read as a watch rather than as a pie chart. */}
          {Array.from({ length: 60 }, (_, i) => {
            const isHour = i % 5 === 0;
            const [x1, y1] = polar(i * 6, R_TICK_OUT);
            const [x2, y2] = polar(i * 6, isHour ? R_TICK_HOUR : R_TICK_MINUTE);
            return (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
                className={isHour ? 'clock-tick-major' : 'clock-tick-minor'} />
            );
          })}

          {/* 12, 2, 4, 6, 8, 10 -- the even hours only, as most watches
              print them. The odd hours keep their long tick, so the face
              stays readable while the numerals stay out of the data's way. */}
          {[12, 2, 4, 6, 8, 10].map((numeral) => {
            const [x, y] = polar((numeral % 12) * 30, R_NUMERAL);
            return (
              <text key={numeral} x={x} y={y}
                className={`clock-numeral${numeral === 12 ? ' is-twelve' : ''}`}
                textAnchor="middle" dominantBaseline="central">{numeral}</text>
            );
          })}

          {/* Two tracks, so an hour with no steps still reads as an hour. */}
          <circle cx={C} cy={C} r={(R_PM_IN + R_PM_OUT) / 2} className="clock-track"
            strokeWidth={R_PM_OUT - R_PM_IN} />
          <circle cx={C} cy={C} r={(R_AM_IN + R_AM_OUT) / 2} className="clock-track"
            strokeWidth={R_AM_OUT - R_AM_IN} />

          {hours.map((h) => {
            const isPM = h.hour >= 12;
            const ringIn = isPM ? R_PM_IN : R_AM_IN;
            const ringOut = isPM ? R_PM_OUT : R_AM_OUT;
            const outer = ringIn + (h.steps / peak) * (ringOut - ringIn);
            const isActive = selected === h.hour;
            return (
              <path
                key={h.hour}
                ref={(node) => { segmentRefs.current[h.hour] = node; }}
                d={wedgePath(h.hour, ringIn, Math.max(ringIn + 1.5, outer))}
                fill={STATE_COLOURS[h.state] ?? '#C9BFAE'}
                className={`clock-wedge${isActive ? ' is-selected' : ''}`}
                role="radio" aria-checked={isActive} aria-label={describe(h)}
                tabIndex={isActive || (selected === null && h.hour === 0) ? 0 : -1}
                onMouseEnter={() => setHovered(h.hour)}
                onFocus={() => setHovered(h.hour)}
                onClick={() => { setHovered(null); setPinned(h.hour); }}
                onKeyDown={(e) => onKeyDown(e, h.hour)}
              />
            );
          })}

          {/* Ring labels, so nobody has to guess which half of the day is
              which. Placed on the quiet diagonal rather than over a numeral. */}
          <text x={C} y={C - (R_PM_IN + R_PM_OUT) / 2 - 1} className="clock-ring-label"
            textAnchor="middle" dominantBaseline="central">PM</text>
          <text x={C} y={C - (R_AM_IN + R_AM_OUT) / 2 - 1} className="clock-ring-label"
            textAnchor="middle" dominantBaseline="central">AM</text>

          {/* A marker on the selected hour, on whichever ring it belongs to. */}
          {active && (
            <line
              x1={polar((active.hour % 12) * 30 + 15, active.hour >= 12 ? R_PM_IN : R_AM_IN)[0]}
              y1={polar((active.hour % 12) * 30 + 15, active.hour >= 12 ? R_PM_IN : R_AM_IN)[1]}
              x2={polar((active.hour % 12) * 30 + 15, active.hour >= 12 ? R_PM_OUT + 5 : R_AM_OUT + 5)[0]}
              y2={polar((active.hour % 12) * 30 + 15, active.hour >= 12 ? R_PM_OUT + 5 : R_AM_OUT + 5)[1]}
              className="clock-hand" />
          )}

          {/* The hands. Hour and minute sweep from fractional values so they
              creep like a real movement instead of stepping. */}
          {now && (
            <g className="clock-hands">
              <line x1={C} y1={C}
                x2={polar(hourAngle, R_HAND_HOUR)[0]} y2={polar(hourAngle, R_HAND_HOUR)[1]}
                className="clock-hand-hour" />
              <line x1={C} y1={C}
                x2={polar(minuteAngle, R_HAND_MIN)[0]} y2={polar(minuteAngle, R_HAND_MIN)[1]}
                className="clock-hand-minute" />
              <line
                x1={polar(secondAngle + 180, 22)[0]} y1={polar(secondAngle + 180, 22)[1]}
                x2={polar(secondAngle, R_HAND_SEC)[0]} y2={polar(secondAngle, R_HAND_SEC)[1]}
                className="clock-hand-second" />
            </g>
          )}

          {/* The centre is a pin, as on a watch. */}
          <circle cx={C} cy={C} r="6" className="clock-pin" />
          <circle cx={C} cy={C} r="2.5" className="clock-pin-centre" />
        </svg>
      </div>

      {detail}
      {timeNav}
      <ClockTable hours={hours} />
    </div>
  );
}

function ClockTable({ hours }: { hours: HourDatum[] }) {
  return (
    <ChartDataTable
      caption="Movement by hour"
      columns={['Hour', 'Steps', 'Active kcal', 'Distance (km)', 'Avg HR', 'Mostly']}
      rows={hours.map((h) => [
        `${hourLabel(h.hour)} (${spokenHour(h.hour)})`,
        h.steps.toLocaleString(),
        String(Math.round(h.kcal)),
        h.km.toFixed(2),
        h.bpm > 0 ? String(h.bpm) : '—',
        STATE_NAMES[h.state] ?? h.state,
      ])}
    />
  );
}
