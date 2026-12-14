import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../api/client';
import { ActivityPage } from '../components/ActivityPage';
import { LiveActivityCard } from '../components/LiveActivityCard';
import { ToastProvider } from '../components/Toast';
import type {
  ApiActivityHistory,
  ApiActivityInsight,
  ApiActivitySummary,
  ApiDevicePreset,
  ApiLiveActivity,
  ApiWearableDevice,
} from '../api/types';

const DEVICE: ApiWearableDevice = {
  id: 1,
  preset_key: 'apple_watch_s9',
  vendor: 'Apple',
  model_name: 'Watch Series 9',
  is_mock: true,
  is_active: true,
  battery_pct: 78,
  last_synced_at: '2026-12-14T09:30:00',
  connected_at: '2026-12-07T08:00:00',
};

const LIVE: ApiLiveActivity = {
  connected: true,
  device: DEVICE,
  is_live: true,
  server_time: '2026-12-14T09:31:00',
  log_date: '2026-12-14',
  heart_rate_bpm: 92,
  activity_state: 'walk',
  activity_label: 'Walking',
  steps_today: 6420,
  active_calories_today: 318.4,
  distance_km_today: 4.81,
  exercise_minutes_today: 22,
  spo2_pct: 97.6,
  heart_rate_zone: 'Fat burn',
  goals: { steps: 10000, active_calories: 500, exercise_minutes: 30, sleep_hours: 8 },
  recent_heart_rates: [62, 65, 71, 84, 92],
};

const DISCONNECTED: ApiLiveActivity = {
  ...LIVE,
  connected: false,
  device: null,
  is_live: false,
  heart_rate_bpm: 0,
  steps_today: 0,
  active_calories_today: 0,
  distance_km_today: 0,
  exercise_minutes_today: 0,
  goals: null,
  recent_heart_rates: [],
};

const SUMMARY: ApiActivitySummary = {
  log_date: '2026-12-14',
  device: DEVICE,
  steps: 9120,
  distance_km: 6.84,
  total_calories_burned: 2410.5,
  active_calories_burned: 612.3,
  active_minutes: 96,
  exercise_minutes: 45,
  stand_hours: 11,
  avg_heart_rate: 78,
  resting_heart_rate: 56,
  max_heart_rate: 164,
  avg_spo2_pct: 97.4,
  sleep_hours: 7.2,
  sleep_quality_pct: 84.5,
  sample_count: 1140,
  last_sample_at: '2026-12-14T19:00:00',
  goals: { steps: 10000, active_calories: 500, exercise_minutes: 30, sleep_hours: 8 },
  hourly_hr_min: Array.from({ length: 24 }, () => 58),
  hourly_hr_max: Array.from({ length: 24 }, () => 96),
  hourly_distance_km: Array.from({ length: 24 }, () => 0.4),
  hourly_active_calories: Array.from({ length: 24 }, () => 18),
  hourly_state: Array.from({ length: 24 }, (_, h) => (h < 6 ? 'sleep' : h === 18 ? 'workout' : 'rest')),
  max_heart_rate_estimated: 189,
  hr_zones: [
    { name: 'Resting', min_bpm: 0, max_bpm: 76, minutes: 900 },
    { name: 'Warm up', min_bpm: 76, max_bpm: 94, minutes: 300 },
    { name: 'Fat burn', min_bpm: 94, max_bpm: 121, minutes: 180 },
    { name: 'Cardio', min_bpm: 121, max_bpm: 144, minutes: 45 },
    { name: 'Peak', min_bpm: 144, max_bpm: 189, minutes: 15 },
  ],
  hourly_steps: Array.from({ length: 24 }, (_, hour) => (hour >= 7 && hour <= 20 ? 600 : 0)),
  hourly_heart_rate: Array.from({ length: 24 }, () => 70),
  workouts: [
    {
      name: 'Run',
      started_at: '2026-12-14T17:30:00',
      ended_at: '2026-12-14T18:08:00',
      duration_minutes: 38,
      calories_burned: 412.5,
      avg_heart_rate: 148,
      peak_heart_rate: 164,
      distance_km: 6.1,
      steps: 5600,
    },
  ],
};

const INSIGHT: ApiActivityInsight = {
  log_date: '2026-12-14',
  has_device: true,
  base_target_calories: 2200,
  active_calories_burned: 612.3,
  credited_calories: 300.5,
  adjusted_target_calories: 2501,
  consumed_calories: 1450,
  remaining_calories: 1051,
  extra_protein_g: 9.8,
  extra_water_ml: 735,
  readiness_score: 82.4,
  readiness_label: 'Primed',
  headline: 'Your training lifts today’s target to about 2501 kcal.',
  tips: ['Front-load protein after the session.'],
};

const HISTORY: ApiActivityHistory = {
  period_days: 14,
  avg_steps: 8800,
  avg_active_calories: 540,
  avg_sleep_hours: 7.1,
  total_exercise_minutes: 240,
  days: Array.from({ length: 14 }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    steps: 8000 + index * 100,
    active_calories_burned: 500,
    exercise_minutes: 20,
    sleep_hours: 7,
    resting_heart_rate: 56,
    avg_heart_rate: 76,
    distance_km: 6,
  })),
};

const PRESETS: ApiDevicePreset[] = [
  { key: 'apple_watch_s9', vendor: 'Apple', model_name: 'Watch Series 9', description: 'Everyday wear.' },
  { key: 'garmin_fr_265', vendor: 'Garmin', model_name: 'Forerunner 265', description: 'Training-focused.' },
];

function renderPage(ui: React.ReactElement) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('LiveActivityCard', () => {
  it('prompts to pair when no watch is connected', async () => {
    vi.spyOn(api, 'liveActivity').mockResolvedValue(DISCONNECTED);
    const onOpen = vi.fn();
    renderPage(<LiveActivityCard onOpenActivity={onOpen} />);

    const button = await screen.findByRole('button', { name: /connect a device/i });
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalled();
  });

  it('shows the live readout and labels simulated data as a mock', async () => {
    vi.spyOn(api, 'liveActivity').mockResolvedValue(LIVE);
    renderPage(<LiveActivityCard onOpenActivity={vi.fn()} />);

    expect(await screen.findByText('92')).toBeTruthy();
    expect(screen.getByText('Fat burn')).toBeTruthy();
    expect(screen.getByText('Walking')).toBeTruthy();
    expect(screen.getByText('6,420')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    // Synthetic data must never be presented as a measurement.
    expect(screen.getByText('MOCK')).toBeTruthy();
  });

  it('reports idle rather than live when the stream has fallen behind', async () => {
    vi.spyOn(api, 'liveActivity').mockResolvedValue({ ...LIVE, is_live: false });
    renderPage(<LiveActivityCard onOpenActivity={vi.fn()} />);

    expect(await screen.findByText('Idle')).toBeTruthy();
    expect(screen.queryByText('LIVE')).toBeNull();
  });
});

describe('ActivityPage', () => {
  function stubConnected() {
    vi.spyOn(api, 'liveActivity').mockResolvedValue(LIVE);
    vi.spyOn(api, 'connectedDevices').mockResolvedValue([DEVICE]);
    vi.spyOn(api, 'availableDevices').mockResolvedValue(PRESETS);
    vi.spyOn(api, 'activitySummary').mockResolvedValue(SUMMARY);
    vi.spyOn(api, 'activitySamples').mockResolvedValue([]);
    vi.spyOn(api, 'activityHistory').mockResolvedValue(HISTORY);
    vi.spyOn(api, 'activityInsights').mockResolvedValue(INSIGHT);
  }

  it('offers the device catalogue and pairs the one chosen', async () => {
    vi.spyOn(api, 'liveActivity').mockResolvedValue(DISCONNECTED);
    vi.spyOn(api, 'connectedDevices').mockResolvedValue([]);
    vi.spyOn(api, 'availableDevices').mockResolvedValue(PRESETS);
    vi.spyOn(api, 'activityInsights').mockResolvedValue({
      ...INSIGHT,
      has_device: false,
      readiness_label: 'No device',
    });
    const connectSpy = vi
      .spyOn(api, 'connectDevice')
      .mockResolvedValue({ device: DEVICE, synced_days: 7, samples_written: 9000, summary: SUMMARY });

    renderPage(<ActivityPage selectedDate="2026-12-14" isToday />);

    const garmin = await screen.findByText('Forerunner 265');
    fireEvent.click(garmin);

    await waitFor(() => expect(connectSpy).toHaveBeenCalledWith('garmin_fr_265', 7));
  });

  it('states plainly that no wearable SDK is integrated', async () => {
    vi.spyOn(api, 'liveActivity').mockResolvedValue(DISCONNECTED);
    vi.spyOn(api, 'connectedDevices').mockResolvedValue([]);
    vi.spyOn(api, 'availableDevices').mockResolvedValue(PRESETS);
    vi.spyOn(api, 'activityInsights').mockResolvedValue({ ...INSIGHT, has_device: false });

    renderPage(<ActivityPage selectedDate="2026-12-14" isToday />);
    expect(await screen.findByText(/no wearable sdk is integrated/i)).toBeTruthy();
  });

  it('shows what the activity means for the day’s eating', async () => {
    stubConnected();
    renderPage(<ActivityPage selectedDate="2026-12-14" isToday />);

    expect(await screen.findByText(INSIGHT.headline)).toBeTruthy();
    // The adjusted target is the figure the page exists to produce, so it is
    // the one rendered large; the base is stated beside it as the derivation.
    expect(screen.getByText(/2,501/)).toBeTruthy();
    expect(screen.getByText(/2,200 base/)).toBeTruthy();
    expect(screen.getByText('+9.8')).toBeTruthy();
    expect(screen.getByText('+735')).toBeTruthy();     // extra water
    expect(screen.getByText(/Primed · 82/)).toBeTruthy();
  });

  it('explains that only part of a burn is credited back', async () => {
    stubConnected();
    renderPage(<ActivityPage selectedDate="2026-12-14" isToday />);

    // The partial credit is the one number a user is most likely to dispute,
    // so the reason must be on screen, not only in the backend.
    expect(await screen.findByText(/over-report energy/i)).toBeTruthy();
  });

  it('lists the day’s training session with its heart-rate range', async () => {
    stubConnected();
    renderPage(<ActivityPage selectedDate="2026-12-14" isToday />);

    expect(await screen.findByText('Run')).toBeTruthy();
    expect(screen.getByText('38 min')).toBeTruthy();
    expect(screen.getByText('148 bpm avg')).toBeTruthy();
    expect(screen.getByText('164 bpm peak')).toBeTruthy();
  });

  it('reloads and notifies the dashboard after a sync', async () => {
    stubConnected();
    const syncSpy = vi
      .spyOn(api, 'syncActivity')
      .mockResolvedValue({ device: DEVICE, synced_days: 1, samples_written: 12, summary: SUMMARY });
    const onChanged = vi.fn();

    renderPage(<ActivityPage selectedDate="2026-12-14" isToday onActivityChanged={onChanged} />);

    fireEvent.click(await screen.findByRole('button', { name: /sync now/i }));
    await waitFor(() => expect(syncSpy).toHaveBeenCalledWith(1));
    // A changed activity credit moves the calorie target on the dashboard.
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('reads a past day from the date it was given, not today', async () => {
    stubConnected();
    renderPage(<ActivityPage selectedDate="2026-12-09" isToday={false} />);

    await waitFor(() => expect(api.activitySummary).toHaveBeenCalledWith('2026-12-09'));
    expect(screen.getByText(/Reviewing 2026-12-09/)).toBeTruthy();
  });
});
