import type { ApiLiveActivity } from '../api/types';
import { IconWatch, IconHeart, IconArrowRight, StateIcon } from './icons';
import { useLiveActivity } from '../hooks/useLiveActivity';

interface LiveActivityCardProps {
  /** Opens the full Live Activity tab. */
  onOpenActivity: () => void;
}

/** A 60-point heart-rate trace. Sparkline, not a chart: no axes, no legend. */
function HeartTrace({ values }: { values: number[] }) {
  if (values.length < 2) return null;

  const width = 240;
  const height = 44;
  const min = Math.min(...values);
  const max = Math.max(...values);
  // A flat trace would otherwise divide by zero and collapse onto one line.
  const span = Math.max(8, max - min);

  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      className="hr-trace"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Heart rate over the last ${values.length} minutes, ${min} to ${max} bpm`}
    >
      <polyline points={points} fill="none" stroke="var(--rust)" strokeWidth="2" />
    </svg>
  );
}

function Ring({
  label,
  value,
  goal,
  unit,
  tone,
}: {
  label: string;
  value: number;
  goal: number;
  unit: string;
  tone: string;
}) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="activity-ring">
      <svg viewBox="0 0 64 64" className="activity-ring-svg" role="img" aria-label={`${label}: ${value} of ${goal} ${unit}`}>
        <circle cx="32" cy="32" r={radius} className="ring-track" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          className={`ring-fill ring-${tone}`}
          strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
          transform="rotate(-90 32 32)"
        />
      </svg>
      <div className="activity-ring-text">
        <strong>{Math.round(pct)}%</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function LiveActivityCard({ onOpenActivity }: LiveActivityCardProps) {
  const { live, loading, error } = useLiveActivity(true);

  if (loading && !live) {
    return (
      <div className="dash-card live-activity-card">
        <h2 className="dash-card-title"><IconWatch /> Live Activity</h2>
        <p className="card-subtitle">Reading from your watch…</p>
      </div>
    );
  }

  if (!live?.connected) {
    return (
      <div className="dash-card live-activity-card">
        <div className="card-header-row">
          <div>
            <h2 className="dash-card-title"><IconWatch /> Live Activity</h2>
            <p className="card-subtitle">No smart watch connected</p>
          </div>
        </div>
        <p className="activity-empty-copy">
          Pair a watch to let your calorie budget, protein target and hydration goal follow what
          you actually did today, rather than your profile alone.
        </p>
        <button type="button" className="btn-flat-primary activity-connect-btn" onClick={onOpenActivity}>
          Connect a device
        </button>
      </div>
    );
  }

  return <ConnectedCard live={live} error={error} onOpenActivity={onOpenActivity} />;
}

function ConnectedCard({
  live,
  error,
  onOpenActivity,
}: {
  live: ApiLiveActivity;
  error: string | null;
  onOpenActivity: () => void;
}) {
  const goals = live.goals;

  return (
    <div className="dash-card live-activity-card">
      <div className="card-header-row">
        <div>
          <h2 className="dash-card-title"><IconWatch /> Live Activity</h2>
          <p className="card-subtitle">
            {live.device?.vendor} {live.device?.model_name}
            {live.device?.is_mock && <span className="mock-chip" title="Simulated data — no watch is really paired">MOCK</span>}
          </p>
        </div>
        <span className={`live-pill ${live.is_live ? 'is-live' : 'is-stale'}`}>
          <span className="live-dot" />
          {live.is_live ? 'LIVE' : 'Idle'}
        </span>
      </div>

      {error && <p className="activity-stale-note">Reconnecting to the activity service…</p>}

      <div className="live-vitals-row">
        <div className="vital-hr">
          <span className="hr-heart"><IconHeart size={15} /></span>
          <strong className="hr-number">{live.heart_rate_bpm}</strong>
          <span className="hr-unit">bpm</span>
          <span className="hr-zone">{live.heart_rate_zone}</span>
        </div>
        <div className="vital-state">
          <span className="state-icon"><StateIcon state={live.activity_state} size={16} /></span>
          <span className="state-label">{live.activity_label}</span>
          <span className="state-spo2">SpO₂ {live.spo2_pct}%</span>
        </div>
      </div>

      <HeartTrace values={live.recent_heart_rates} />

      <div className="live-metrics-grid">
        <div className="live-metric">
          <span className="live-metric-val">{live.steps_today.toLocaleString()}</span>
          <span className="live-metric-lbl">steps</span>
        </div>
        <div className="live-metric">
          <span className="live-metric-val">{Math.round(live.active_calories_today)}</span>
          <span className="live-metric-lbl">active kcal</span>
        </div>
        <div className="live-metric">
          <span className="live-metric-val">{live.distance_km_today.toFixed(2)}</span>
          <span className="live-metric-lbl">km</span>
        </div>
        <div className="live-metric">
          <span className="live-metric-val">{live.exercise_minutes_today}</span>
          <span className="live-metric-lbl">min exercise</span>
        </div>
      </div>

      {goals && (
        <div className="activity-rings-row">
          <Ring label="Move" value={live.active_calories_today} goal={goals.active_calories} unit="kcal" tone="move" />
          <Ring label="Steps" value={live.steps_today} goal={goals.steps} unit="steps" tone="steps" />
          <Ring label="Exercise" value={live.exercise_minutes_today} goal={goals.exercise_minutes} unit="minutes" tone="exercise" />
        </div>
      )}

      <button type="button" className="btn-text-action activity-more-link" onClick={onOpenActivity}>
        Open the full activity view <IconArrowRight size={15} />
      </button>
    </div>
  );
}
