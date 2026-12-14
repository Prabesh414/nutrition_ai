import { useState } from 'react';

import type { ApiActivitySummary } from '../api/types';
import { HeartRateDayChart } from './HeartRateDayChart';
import { MovementClock } from './MovementClock';
import { STATE_COLOURS, STATE_NAMES } from './chartPalette';
import { nepalTimeNow } from '../hooks/useNepalTime';

type View = 'heart' | 'movement';

/**
 * The day, by hour, as one card with two views.
 *
 * These were two separate cards, each carrying its own title, subtitle,
 * legend and collapsible table. That is four pieces of furniture duplicated
 * to show the same 24 hours measured two ways, and it was the single biggest
 * source of clutter on the page. One card, one legend, one segmented
 * control: the furniture is paid for once.
 *
 * Nothing is hidden that was not already a scroll away, and the control
 * states plainly what the alternative is.
 */
export function DayDetail({
  summary,
  isToday,
}: {
  summary: ApiActivitySummary;
  isToday: boolean;
}) {
  // Movement first. The clock is the view people come to this card for, and
  // defaulting to heart rate meant it did not appear until a tab was clicked
  // -- a feature nobody can find is not a feature.
  const [view, setView] = useState<View>('movement');

  return (
    <section className="day-detail">
      <header className="day-detail-head">
        <h2 className="section-title">The day, hour by hour</h2>
        <div className="segmented" role="tablist" aria-label="Choose a measure">
          <button
            type="button" role="tab" id="tab-movement"
            aria-selected={view === 'movement'} aria-controls="panel-day"
            tabIndex={view === 'movement' ? 0 : -1}
            className={`segmented-btn${view === 'movement' ? ' is-active' : ''}`}
            onClick={() => setView('movement')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') setView('heart');
            }}
          >
            Movement clock
          </button>
          <button
            type="button" role="tab" id="tab-heart"
            aria-selected={view === 'heart'} aria-controls="panel-day"
            tabIndex={view === 'heart' ? 0 : -1}
            className={`segmented-btn${view === 'heart' ? ' is-active' : ''}`}
            onClick={() => setView('heart')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') setView('movement');
            }}
          >
            Heart rate
          </button>
        </div>
      </header>

      <div id="panel-day" role="tabpanel"
        aria-labelledby={view === 'heart' ? 'tab-heart' : 'tab-movement'}>
        {view === 'heart' ? (
          <>
            <p className="section-note">
              Each bar is one hour, from that hour&rsquo;s lowest reading to its highest.
              Zones come from your age.
            </p>
            <HeartRateDayChart
              hourlyMin={summary.hourly_hr_min}
              hourlyMax={summary.hourly_hr_max}
              hourlyAvg={summary.hourly_heart_rate}
              hourlyState={summary.hourly_state}
              zones={summary.hr_zones}
              restingBpm={summary.resting_heart_rate}
            />
          </>
        ) : (
          <>
            <p className="section-note">
              Midnight at the top, running clockwise. Each wedge is an hour; its length
              is the steps you took.{' '}
              {isToday && <>The thin hand tracks the current time in Nepal.</>}
            </p>
            <MovementClock
              hourlySteps={summary.hourly_steps}
              hourlyHeartRate={summary.hourly_heart_rate}
              hourlyDistanceKm={summary.hourly_distance_km}
              hourlyActiveCalories={summary.hourly_active_calories}
              hourlyState={summary.hourly_state}
              totalSteps={summary.steps}
              initialHour={isToday ? nepalTimeNow().hours : null}
              live={isToday}
            />
          </>
        )}
      </div>

      {/* One legend for both views, not one each. */}
      <ul className="state-legend" aria-hidden="true">
        {Object.entries(STATE_NAMES).map(([state, name]) => (
          <li key={state} className="state-legend-item">
            <span className="state-swatch" style={{ backgroundColor: STATE_COLOURS[state] }} />
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}
