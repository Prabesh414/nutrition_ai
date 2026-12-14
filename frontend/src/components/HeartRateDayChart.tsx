import { useId, useMemo, useRef, useState } from 'react';

import type { ApiHeartRateZone } from '../api/types';
import { ChartDataTable } from './ChartDataTable';
import { STATE_COLOURS, STATE_NAMES } from './chartPalette';

const W = 760;
const H = 190;
const PAD_L = 34;
const PAD_R = 10;
const PAD_T = 12;
const PAD_B = 26;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;
const COL_W = PLOT_W / 24;

export interface HeartRateDayChartProps {
  hourlyMin: number[];
  hourlyMax: number[];
  hourlyAvg: number[];
  hourlyState: string[];
  zones: ApiHeartRateZone[];
  restingBpm: number;
}

const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const formatMinutes = (minutes: number) => {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

/** Zone colours: one ramp, lightest at rest through to the accent at peak. */
const ZONE_COLOURS: Record<string, string> = {
  Resting: '#D9D2C5',
  'Warm up': '#C3A86B',
  'Fat burn': '#7E9B6A',
  Cardio: '#C97A4A',
  Peak: '#B85036',
};

/**
 * The day's heart rate as per-hour range bars, with time-in-zone beneath.
 *
 * Two decisions here follow what the established apps do rather than what is
 * easiest to draw:
 *
 * Apple Health draws the day as min-max bars, not a line. Heart rate is
 * sampled sparsely and in bursts; a polyline through those samples draws a
 * continuity and a precision the signal does not have. The range is the
 * honest shape, and it carries more information in less ink -- an hour
 * spanning 76-140 bpm and an hour spanning 59-63 look identical once
 * averaged into a line.
 *
 * Garmin and Whoop both present time-in-zone as its own summary rather than
 * as tinted bands behind the trace. Bands behind data compete with the data;
 * a single stacked bar answers "how hard was today" at a glance and leaves
 * the chart above it clean.
 */
export function HeartRateDayChart({
  hourlyMin,
  hourlyMax,
  hourlyAvg,
  hourlyState,
  zones,
  restingBpm,
}: HeartRateDayChartProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const headingId = useId();
  const columnRefs = useRef<(SVGRectElement | null)[]>([]);

  const hours = useMemo(
    () =>
      Array.from({ length: 24 }, (_, hour) => ({
        hour,
        min: hourlyMin[hour] ?? 0,
        max: hourlyMax[hour] ?? 0,
        avg: hourlyAvg[hour] ?? 0,
        state: hourlyState[hour] ?? 'rest',
      })).filter(() => true),
    [hourlyMin, hourlyMax, hourlyAvg, hourlyState],
  );

  const recorded = hours.filter((h) => h.max > 0);
  if (recorded.length === 0) {
    return <p className="empty-logs-text">No heart-rate data for this day yet.</p>;
  }

  const yMax = Math.ceil((Math.max(...recorded.map((h) => h.max)) + 6) / 10) * 10;
  const yMin = Math.max(0, Math.floor((Math.min(...recorded.map((h) => h.min)) - 6) / 10) * 10);
  const span = Math.max(1, yMax - yMin);
  const y = (bpm: number) => PAD_T + PLOT_H - ((bpm - yMin) / span) * PLOT_H;

  const peak = recorded.reduce((best, h) => (h.max > best.max ? h : best), recorded[0]!);
  const active = selected === null ? null : hours[selected]!;

  const totalZoneMinutes = zones.reduce((sum, z) => sum + z.minutes, 0);
  const zoneOf = (bpm: number) =>
    zones.find((z) => bpm >= z.min_bpm && bpm < z.max_bpm)?.name ??
    zones[zones.length - 1]?.name ??
    '';

  const describe = (h: (typeof hours)[number]) =>
    h.max === 0
      ? `${hourLabel(h.hour)}, no reading`
      : `${hourLabel(h.hour)}, ${h.min} to ${h.max} bpm, average ${h.avg}, ` +
        `${zoneOf(h.avg)} zone, ${STATE_NAMES[h.state] ?? h.state}`;

  // The same roving-tabindex model the movement dial uses, so both day charts
  // behave identically under the keyboard.
  const onKeyDown = (event: React.KeyboardEvent, hour: number) => {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    let next: number | null = null;
    if (event.key in moves) next = (hour + moves[event.key]! + 24) % 24;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 23;
    else if (event.key === 'Escape') { setSelected(null); return; }
    if (next === null) return;
    event.preventDefault();
    setSelected(next);
    columnRefs.current[next]?.focus();
  };

  return (
    <div className="hr-day">
      <p className="sr-only" id={headingId}>
        Heart rate by hour, shown as the range from lowest to highest. Use the
        arrow keys to move between hours.
      </p>

      <div className="hr-day-readout" aria-live="polite">
        {active && active.max > 0 ? (
          <>
            <span className="hr-day-time">{hourLabel(active.hour)}</span>
            <span className="hr-day-range">
              {active.min}<span className="hr-day-dash">–</span>{active.max}
              <small> bpm</small>
            </span>
            <span className="hr-day-avg">avg {active.avg}</span>
            <span
              className="hr-day-zone"
              style={{ borderColor: ZONE_COLOURS[zoneOf(active.avg)] }}
            >
              {zoneOf(active.avg)} zone
            </span>
            <span className="hr-day-state" style={{ color: STATE_COLOURS[active.state] }}>
              {STATE_NAMES[active.state] ?? active.state}
            </span>
          </>
        ) : (
          <>
            <span className="hr-day-range">
              {restingBpm}<small> bpm resting</small>
            </span>
            <span className="hr-day-avg">
              peak {peak.max} at {hourLabel(peak.hour)}
            </span>
            <span className="hr-day-hint">Hover or focus an hour</span>
          </>
        )}
      </div>

      <svg className="hr-day-svg" viewBox={`0 0 ${W} ${H}`} role="radiogroup"
        aria-labelledby={headingId} onMouseLeave={() => setSelected(null)}>
        {/* Horizontal rules, drawn under everything and kept faint. */}
        {Array.from({ length: 4 }, (_, i) => yMin + (span / 3) * i).map((bpm) => (
          <g key={bpm}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(bpm)} y2={y(bpm)}
              stroke="var(--stone)" strokeWidth="0.5" opacity="0.45" />
            <text x={PAD_L - 7} y={y(bpm)} className="hr-axis-label"
              textAnchor="end" dominantBaseline="middle">{Math.round(bpm)}</text>
          </g>
        ))}

        {/* Resting rate: dashed, so it is distinct without relying on colour. */}
        {restingBpm > yMin && restingBpm < yMax && (
          <>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(restingBpm)} y2={y(restingBpm)}
              stroke="var(--earth)" strokeWidth="1" strokeDasharray="4 4" opacity="0.5" />
            <text x={W - PAD_R} y={y(restingBpm) - 4} className="hr-resting-label"
              textAnchor="end">resting</text>
          </>
        )}

        {hours.map((h) => {
          const cx = PAD_L + h.hour * COL_W + COL_W / 2;
          const isActive = selected === h.hour;
          if (h.max === 0) {
            return (
              <rect key={h.hour} ref={(n) => { columnRefs.current[h.hour] = n; }}
                x={PAD_L + h.hour * COL_W} y={PAD_T} width={COL_W} height={PLOT_H}
                fill="transparent" role="radio" aria-checked={isActive}
                aria-label={describe(h)} tabIndex={-1} />
            );
          }
          const top = y(h.max);
          const bottom = y(h.min);
          const capsuleW = Math.min(11, COL_W * 0.52);
          return (
            <g key={h.hour} className={`hr-col${isActive ? ' is-selected' : ''}`}>
              {/* Full-height hit area: a quiet hour's capsule is only a few
                  pixels tall, far below a usable target. */}
              <rect
                ref={(n) => { columnRefs.current[h.hour] = n; }}
                x={PAD_L + h.hour * COL_W} y={PAD_T}
                width={COL_W} height={PLOT_H} fill="transparent"
                role="radio" aria-checked={isActive} aria-label={describe(h)}
                tabIndex={isActive || (selected === null && h.hour === 0) ? 0 : -1}
                onMouseEnter={() => setSelected(h.hour)}
                onFocus={() => setSelected(h.hour)}
                onClick={() => setSelected(h.hour)}
                onKeyDown={(e) => onKeyDown(e, h.hour)}
                className="hr-col-hit"
              />
              <rect className="hr-col-range"
                x={cx - capsuleW / 2} y={top}
                width={capsuleW} height={Math.max(capsuleW, bottom - top)}
                rx={capsuleW / 2} fill={ZONE_COLOURS[zoneOf(h.avg)] ?? 'var(--stone)'} />
              {/* The hour's average, as Apple's charts mark it. */}
              <circle className="hr-col-avg" cx={cx} cy={y(h.avg)} r="2"
                fill="var(--cream)" opacity="0.9" />
            </g>
          );
        })}

        {[0, 6, 12, 18].map((hour) => (
          <text key={hour} x={PAD_L + hour * COL_W + COL_W / 2} y={H - 8}
            className="hr-axis-label" textAnchor="middle">{hourLabel(hour)}</text>
        ))}
      </svg>

      {/* Time in zone, as its own summary rather than a wash behind the data. */}
      {totalZoneMinutes > 0 && (
        <div className="zone-summary">
          <div className="zone-bar" role="img"
            aria-label={`Time in each heart-rate zone: ${zones
              .filter((z) => z.minutes > 0)
              .map((z) => `${z.name} ${formatMinutes(z.minutes)}`)
              .join(', ')}`}>
            {zones.filter((z) => z.minutes > 0).map((z) => (
              <span key={z.name} className="zone-bar-seg"
                style={{
                  width: `${(z.minutes / totalZoneMinutes) * 100}%`,
                  backgroundColor: ZONE_COLOURS[z.name] ?? 'var(--stone)',
                }} />
            ))}
          </div>
          <ul className="zone-legend">
            {zones.filter((z) => z.minutes > 0).map((z) => (
              <li key={z.name}>
                <span className="zone-swatch"
                  style={{ backgroundColor: ZONE_COLOURS[z.name] ?? 'var(--stone)' }} />
                <span className="zone-legend-name">{z.name}</span>
                <span className="zone-legend-time">{formatMinutes(z.minutes)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ChartDataTable
        caption="Heart rate by hour"
        columns={['Hour', 'Low', 'Average', 'High', 'Zone', 'Doing']}
        rows={hours.map((h) => [
          hourLabel(h.hour),
          h.max === 0 ? '—' : String(h.min),
          h.max === 0 ? '—' : String(h.avg),
          h.max === 0 ? '—' : String(h.max),
          h.max === 0 ? '—' : zoneOf(h.avg),
          STATE_NAMES[h.state] ?? h.state,
        ])}
      />
    </div>
  );
}
