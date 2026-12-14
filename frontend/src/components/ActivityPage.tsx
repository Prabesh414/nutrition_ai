import { useCallback, useEffect, useState } from 'react';

import { api } from '../api/client';
import type {
  ApiActivityHistory,
  ApiActivityInsight,
  ApiActivitySummary,
  ApiDevicePreset,
  ApiWearableDevice,
} from '../api/types';
import { Reveal } from './Reveal';
import { DayDetail } from './DayDetail';
import {
  IconWatch, IconHeart, IconDumbbell, IconTrend, IconBowl,
  IconActivity as IconActivityGlyph, IconSync, IconFlame, IconRoute, IconMoon,
} from './icons';
import { useLiveActivity } from '../hooks/useLiveActivity';
import { useToast } from '../hooks/useToast';

interface ActivityPageProps {
  selectedDate: string;
  isToday: boolean;
  /** Re-reads the daily log, so a changed target shows up on the dashboard. */
  onActivityChanged?: () => void;
}

function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function shortDay(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1).toLocaleDateString('en-US', {
    weekday: 'short',
  });
}

/* ------------------------------------------------------------------------ */
/* Device pairing                                                            */
/* ------------------------------------------------------------------------ */

function DevicePanel({
  devices,
  presets,
  busy,
  onConnect,
  onDisconnect,
  onSync,
}: {
  devices: ApiWearableDevice[];
  presets: ApiDevicePreset[];
  busy: boolean;
  onConnect: (key: string) => void;
  onDisconnect: (id: number) => void;
  onSync: () => void;
}) {
  const active = devices.find((device) => device.is_active) ?? null;

  return (
    <div className="dash-card device-panel">
      <div className="card-header-row">
        <div>
          <h2 className="dash-card-title"><IconWatch /> Connected device</h2>
          <p className="card-subtitle">
            {active ? `${active.vendor} ${active.model_name}` : 'Pair a watch to start streaming'}
          </p>
        </div>
        {active && (
          <button type="button" className="btn-text-action" disabled={busy} onClick={onSync}>
            <IconSync size={15} /> Sync now
          </button>
        )}
      </div>

      {/* Stated plainly rather than buried: none of this is measured. */}
      <p className="mock-disclosure">
        No wearable SDK is integrated yet. Every device below is a <strong>simulation</strong>,
        generating physiologically shaped sample data so the rest of the app can be built and
        demonstrated against it. Nothing here is a measurement of a real person.
      </p>

      {active ? (
        <div className="device-active-row">
          <div className="device-active-info">
            <span className="device-name">
              {active.vendor} {active.model_name}
              {active.is_mock && <span className="mock-chip">MOCK</span>}
            </span>
            <span className="device-meta">
              Battery {active.battery_pct}% ·{' '}
              {active.last_synced_at ? `Synced ${clockLabel(active.last_synced_at)}` : 'Not yet synced'}
            </span>
          </div>
          <button
            type="button"
            className="btn-flat-secondary device-disconnect"
            disabled={busy}
            onClick={() => onDisconnect(active.id)}
          >
            Disconnect
          </button>
        </div>
      ) : (
        <div className="device-preset-grid">
          {presets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className="device-preset"
              disabled={busy}
              onClick={() => onConnect(preset.key)}
            >
              <strong>{preset.vendor}</strong>
              <span className="device-preset-model">{preset.model_name}</span>
              <span className="device-preset-desc">{preset.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Charts                                                                    */
/* ------------------------------------------------------------------------ */

/** Heart rate across the day, with the activity state shaded underneath. */
/** Steps per day across the history window. */
function HistoryChart({ history }: { history: ApiActivityHistory }) {
  const max = Math.max(1000, ...history.days.map((day) => day.steps));
  return (
    <div className="activity-history-chart">
      {history.days.map((day) => (
        <div
          key={day.date}
          className="history-col"
          title={`${day.date}: ${day.steps.toLocaleString()} steps, ${Math.round(day.active_calories_burned)} active kcal, ${day.sleep_hours}h sleep`}
        >
          <div className="history-bar" style={{ height: `${(day.steps / max) * 100}%` }} />
          <span className="history-lbl">{shortDay(day.date)}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Page                                                                      */
/* ------------------------------------------------------------------------ */

export function ActivityPage({ selectedDate, isToday, onActivityChanged }: ActivityPageProps) {
  const { showToast } = useToast();
  const { live } = useLiveActivity(true);

  const [devices, setDevices] = useState<ApiWearableDevice[]>([]);
  const [presets, setPresets] = useState<ApiDevicePreset[]>([]);
  const [summary, setSummary] = useState<ApiActivitySummary | null>(null);
  const [history, setHistory] = useState<ApiActivityHistory | null>(null);
  const [insight, setInsight] = useState<ApiActivityInsight | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const connected = devices.some((device) => device.is_active);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [deviceList, presetList] = await Promise.all([
        api.connectedDevices(),
        api.availableDevices(),
      ]);
      setDevices(deviceList);
      setPresets(presetList);

      if (deviceList.some((device) => device.is_active)) {
        const [daySummary, trend, dayInsight] = await Promise.all([
          api.activitySummary(selectedDate),
          api.activityHistory(14),
          api.activityInsights(selectedDate),
        ]);
        setSummary(daySummary);
        setHistory(trend);
        setInsight(dayInsight);
      } else {
        setSummary(null);
        setHistory(null);
        setInsight(await api.activityInsights(selectedDate));
      }
    } catch {
      showToast('Could not load activity data', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleConnect = async (key: string) => {
    setBusy(true);
    try {
      const result = await api.connectDevice(key, 7);
      showToast(`Paired ${result.device.vendor} ${result.device.model_name}`, 'success');
      await loadAll();
      onActivityChanged?.();
    } catch {
      showToast('Could not pair the device', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async (id: number) => {
    if (!window.confirm('Disconnect this watch? Its activity history will be removed.')) return;
    setBusy(true);
    try {
      await api.disconnectDevice(id);
      showToast('Device disconnected', 'info');
      await loadAll();
      onActivityChanged?.();
    } catch {
      showToast('Could not disconnect the device', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      const result = await api.syncActivity(1);
      showToast(`Synced ${result.samples_written} new readings`, 'success');
      await loadAll();
      onActivityChanged?.();
    } catch {
      showToast('Sync failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="activity-page">
      <Reveal as="header" className="activity-page-head">
        <div>
          <h1 className="activity-page-title">Live Activity</h1>
          <p className="activity-page-sub">
            {isToday ? 'Streaming today' : `Reviewing ${selectedDate}`} · heart rate, movement,
            training load and sleep, read against your nutrition plan.
          </p>
        </div>
        {live?.connected && (
          <div className="activity-head-live">
            <span className={`live-pill ${live.is_live ? 'is-live' : 'is-stale'}`}>
              <span className="live-dot" />
              {live.is_live ? 'LIVE' : 'Idle'}
            </span>
            <span className="head-hr">
              <IconHeart size={14} /> {live.heart_rate_bpm} bpm · {live.heart_rate_zone}
            </span>
          </div>
        )}
      </Reveal>

      <Reveal index={1}>
        <DevicePanel
        devices={devices}
        presets={presets}
        busy={busy}
        onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onSync={handleSync}
        />
      </Reveal>

      {/* A skeleton rather than a line of text: it reserves the space the
          cards will occupy, so nothing jumps when the data lands. */}
      {loading && (
        <div className="dash-card activity-loading" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading activity…</span>
          <div className="skeleton skeleton-line skeleton-title" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line skeleton-short" />
        </div>
      )}

      {!loading && !connected && (
        <Reveal className="dash-card" index={2}>
          <h2 className="dash-card-title">Why connect a watch?</h2>
          <p className="activity-empty-copy">
            Your calorie and macro targets are currently derived from your height, weight, age and a
            self-reported activity level — a single fixed multiplier that cannot tell a rest day from
            a long run. A watch replaces that guess with the day you actually had: the targets, the
            food recommendations and the coach all move with it.
          </p>
        </Reveal>
      )}

      {!loading && connected && summary && (
        <>
          {/* 1. The glance layer: how was today, before anything is read. */}
          <Reveal className="activity-glance" index={0}>
            <GlanceStat icon={<IconActivityGlyph size={15} />} label="Steps"
              value={summary.steps.toLocaleString()}
              sub={`of ${summary.goals.steps.toLocaleString()}`}
              pct={summary.steps / Math.max(1, summary.goals.steps)} />
            <GlanceStat icon={<IconFlame size={15} />} label="Active"
              value={Math.round(summary.active_calories_burned).toLocaleString()} sub="kcal"
              pct={summary.active_calories_burned / Math.max(1, summary.goals.active_calories)} />
            <GlanceStat icon={<IconRoute size={15} />} label="Distance"
              value={summary.distance_km.toFixed(1)} sub="km" />
            <GlanceStat icon={<IconDumbbell size={15} />} label="Exercise"
              value={String(summary.exercise_minutes)}
              sub={`of ${summary.goals.exercise_minutes} min`}
              pct={summary.exercise_minutes / Math.max(1, summary.goals.exercise_minutes)} />
            <GlanceStat icon={<IconHeart size={15} />} label="Resting HR"
              value={String(summary.resting_heart_rate)} sub="bpm" />
            <GlanceStat icon={<IconMoon size={15} />} label="Sleep"
              value={String(summary.sleep_hours)} sub="h"
              pct={summary.sleep_hours / Math.max(1, summary.goals.sleep_hours)} />
          </Reveal>

          {/* 2. The day, hour by hour. One card, two views: these were two
                cards each carrying a title, subtitle, legend and table to
                show the same 24 hours measured two ways. */}
          <Reveal index={1}>
            <DayDetail summary={summary} isToday={isToday} />
          </Reveal>

          {/* 3. What it means for eating -- the reason the tracker exists.
                The reasoning and the tips sit behind a disclosure: they are
                worth reading once, not on every visit. */}
          {insight?.has_device && (
            <Reveal as="section" className="nutrition-impact" index={2}>
              <header className="section-head">
                <h2 className="section-title"><IconBowl /> What this means for eating</h2>
                <span className={`readiness-pill readiness-${insight.readiness_label.split(' ')[0]?.toLowerCase()}`}>
                  {insight.readiness_label} &middot; {Math.round(insight.readiness_score)}
                </span>
              </header>

              <p className="impact-headline">{insight.headline}</p>

              <div className="impact-figures">
                <div className="impact-figure">
                  <span className="impact-lbl">Target today</span>
                  <strong className="impact-strong">
                    {Math.round(insight.adjusted_target_calories).toLocaleString()}
                    <small>kcal</small>
                  </strong>
                  <span className="impact-delta">
                    {Math.round(insight.base_target_calories).toLocaleString()} base
                    {insight.credited_calories > 0 &&
                      ` + ${Math.round(insight.credited_calories)} earned`}
                  </span>
                </div>
                <div className="impact-figure">
                  <span className="impact-lbl">Remaining</span>
                  <strong>{Math.round(insight.remaining_calories).toLocaleString()}<small>kcal</small></strong>
                  <span className="impact-delta">
                    {Math.round(insight.consumed_calories).toLocaleString()} eaten
                  </span>
                </div>
                <div className="impact-figure">
                  <span className="impact-lbl">Extra protein</span>
                  <strong>+{insight.extra_protein_g}<small>g</small></strong>
                </div>
                <div className="impact-figure">
                  <span className="impact-lbl">Extra water</span>
                  <strong>+{Math.round(insight.extra_water_ml)}<small>ml</small></strong>
                </div>
              </div>

              <details className="impact-why">
                <summary>Why only part of the burn counts</summary>
                <p>
                  {Math.round(insight.active_calories_burned)} active kcal burned, of which{' '}
                  <strong>{Math.round(insight.credited_calories)} kcal</strong> is credited back.
                  Wrist devices over-report energy, and eating all of it back is the usual way a
                  deliberate deficit quietly closes.
                </p>
                {insight.tips.length > 0 && (
                  <ul className="impact-tips">
                    {insight.tips.map((tip) => <li key={tip}>{tip}</li>)}
                  </ul>
                )}
              </details>
            </Reveal>
          )}

          {/* 4. Sessions and the trend they sit in. */}
          <div className="activity-footer-grid">
            <Reveal as="section" className="footer-panel" index={3}>
              <h2 className="section-title"><IconDumbbell /> Training</h2>
              {summary.workouts.length === 0 ? (
                <p className="empty-logs-text">No session recorded on this day.</p>
              ) : (
                <ul className="workout-list">
                  {summary.workouts.map((workout) => (
                    <li key={workout.started_at} className="workout-item">
                      <div className="workout-head">
                        <strong>{workout.name}</strong>
                        <span>{clockLabel(workout.started_at)}</span>
                      </div>
                      <div className="workout-stats">
                        <span>{workout.duration_minutes} min</span>
                        <span>{Math.round(workout.calories_burned)} kcal</span>
                        <span>{workout.avg_heart_rate} bpm avg</span>
                        <span>{workout.peak_heart_rate} bpm peak</span>
                        {workout.distance_km > 0.1 && <span>{workout.distance_km} km</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Reveal>

            {history && (
              <Reveal as="section" className="footer-panel" index={4}>
                <h2 className="section-title"><IconTrend /> Last {history.period_days} days</h2>
                <p className="section-note">
                  {history.avg_steps.toLocaleString()} steps and{' '}
                  {Math.round(history.avg_active_calories)} active kcal a day on average.
                </p>
                <HistoryChart history={history} />
              </Reveal>
            )}
          </div>
        </>
      )}
    </div>
  );
}



/** One figure in the glance band, with its goal ring if it has a goal. */
function GlanceStat({
  icon, label, value, sub, pct,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  pct?: number;
}) {
  const clamped = pct === undefined ? null : Math.max(0, Math.min(1, pct));
  return (
    <div className="glance-stat">
      <span className="glance-icon">{icon}</span>
      <span className="glance-label">{label}</span>
      <span className="glance-value">{value}<small>{sub}</small></span>
      {clamped !== null && (
        <span className="glance-track" role="img"
          aria-label={`${Math.round(clamped * 100)} percent of goal`}>
          <span className="glance-fill" style={{ width: `${clamped * 100}%` }} />
        </span>
      )}
    </div>
  );
}
