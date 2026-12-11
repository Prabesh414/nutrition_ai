import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api/client';
import type { ApiWeightHistory, ApiWeightLog } from '../api/types';
import { useToast } from '../hooks/useToast';

interface WeightProgressCardProps {
  selectedDate: string;
  currentWeight: number | null;
}

function buildWeightHistory(
  entries: ApiWeightLog[],
  periodDays: number,
  fallbackWeight: number | null,
): ApiWeightHistory {
  const sorted = [...entries].sort((a, b) => a.log_date.localeCompare(b.log_date) || a.id - b.id);
  if (sorted.length === 0) {
    return {
      period_days: periodDays,
      current_weight_kg: fallbackWeight,
      start_weight_kg: fallbackWeight,
      change_kg: 0,
      entries: [],
    };
  }
  const startWeight = sorted[0].weight_kg;
  const latestWeight = sorted[sorted.length - 1].weight_kg;
  return {
    period_days: periodDays,
    current_weight_kg: latestWeight,
    start_weight_kg: startWeight,
    change_kg: Math.round((latestWeight - startWeight) * 10) / 10,
    entries: sorted,
  };
}

function formatShortDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function WeightProgressCard({ selectedDate, currentWeight }: WeightProgressCardProps) {
  const { showToast } = useToast();
  const [history, setHistory] = useState<ApiWeightHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [weightInput, setWeightInput] = useState<string>(() =>
    currentWeight && currentWeight > 0 ? String(currentWeight) : '',
  );
  const [showEntries, setShowEntries] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextTempIdRef = useRef(-1);

  const loadWeight = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getWeightHistory(30);
      setHistory(data);
      if (data.current_weight_kg !== null) {
        setWeightInput((prev) => prev || String(data.current_weight_kg));
      }
    } catch {
      // Non-fatal if weight history fails to load
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeight();
  }, [loadWeight]);

  useEffect(() => {
    if (currentWeight && currentWeight > 0) {
      setWeightInput((prev) => prev || String(currentWeight));
    }
  }, [currentWeight]);

  const handleLogWeight = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Math.round(Number(weightInput) * 10) / 10;
    if (!Number.isFinite(parsed) || parsed < 20 || parsed > 400) {
      setError('Enter a weight between 20 and 400 kg.');
      return;
    }

    setError(null);
    const snapshot = history;
    const tempId = nextTempIdRef.current;
    nextTempIdRef.current -= 1;

    const optimisticEntry: ApiWeightLog = {
      id: tempId,
      weight_kg: parsed,
      log_date: selectedDate,
      note: null,
      logged_at: null,
    };

    setHistory((prev) => {
      const existing = prev?.entries ?? [];
      const filtered = existing.filter((e) => e.log_date !== selectedDate);
      return buildWeightHistory([...filtered, optimisticEntry], prev?.period_days ?? 30, currentWeight);
    });

    try {
      const saved = await api.logWeight(parsed, selectedDate);
      setHistory((prev) => {
        const existing = prev?.entries ?? [];
        const updated = existing.map((e) => (e.id === tempId ? saved : e));
        return buildWeightHistory(updated, prev?.period_days ?? 30, currentWeight);
      });
      showToast(`Logged weight: ${parsed} kg`, 'success');
    } catch (err) {
      setHistory(snapshot);
      const msg = err instanceof Error ? err.message : 'Could not save weight check-in.';
      setError(msg);
      showToast(msg, 'error');
    }
  };

  const handleDeleteEntry = async (id: number) => {
    if (id < 0) return;
    const snapshot = history;
    setHistory((prev) => {
      const nextEntries = (prev?.entries ?? []).filter((e) => e.id !== id);
      return buildWeightHistory(nextEntries, prev?.period_days ?? 30, currentWeight);
    });

    try {
      await api.deleteWeightLog(id);
      showToast('Removed weight check-in', 'info');
    } catch {
      setHistory(snapshot);
      showToast('Could not remove weight check-in', 'error');
    }
  };

  const entries = history?.entries ?? [];
  const displayedCurrent = history?.current_weight_kg ?? currentWeight;
  const changeKg = history?.change_kg ?? 0;

  const chartWidth = 340;
  const chartHeight = 110;
  const padX = 16;
  const padY = 16;
  const plotW = chartWidth - padX * 2;
  const plotH = chartHeight - padY * 2;

  const weights = entries.map((e) => e.weight_kg);
  const minW = weights.length > 0 ? Math.min(...weights) : 0;
  const maxW = weights.length > 0 ? Math.max(...weights) : 0;
  const span = Math.max(maxW - minW, 1.0);

  const points = entries.map((entry, idx) => {
    const x =
      entries.length === 1
        ? padX + plotW / 2
        : padX + (idx / (entries.length - 1)) * plotW;
    const y = padY + plotH - ((entry.weight_kg - minW) / span) * plotH;
    return { x, y, entry };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : '';

  const changeLabel =
    changeKg > 0 ? `+${changeKg} kg` : changeKg < 0 ? `${changeKg} kg` : '0.0 kg';

  return (
    <div className="weight-card dash-card">
      <div className="card-header-row">
        <div>
          <h2 className="dash-card-title">⚖️ Weight Progress</h2>
          <p className="card-subtitle">30-day check-in trend &amp; body weight log</p>
        </div>
        {displayedCurrent !== null && (
          <div className="weight-header-metrics">
            <span className="weight-current-pill">{displayedCurrent} kg</span>
            {entries.length >= 2 && (
              <span
                className={`weight-delta-badge ${
                  changeKg < 0 ? 'down' : changeKg > 0 ? 'up' : 'flat'
                }`}
              >
                {changeLabel}
              </span>
            )}
          </div>
        )}
      </div>

      {loading && entries.length === 0 ? (
        <p className="empty-logs-text">Loading weight history…</p>
      ) : entries.length > 0 ? (
        <div className="weight-chart-wrap">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="weight-sparkline-svg"
            role="img"
            aria-label="30-day weight progress chart"
          >
            {areaPath && <path d={areaPath} className="weight-area-fill" />}
            {points.length >= 2 && <path d={linePath} className="weight-line-stroke" />}
            {points.map((pt) => (
              <circle key={pt.entry.id} cx={pt.x} cy={pt.y} r="4" className="weight-point-dot">
                <title>{`${formatShortDate(pt.entry.log_date)}: ${pt.entry.weight_kg} kg`}</title>
              </circle>
            ))}
          </svg>
          <div className="weight-chart-axis">
            <span>{formatShortDate(entries[0].log_date)}</span>
            <span>
              Range: {minW}–{maxW} kg
            </span>
            <span>{formatShortDate(entries[entries.length - 1].log_date)}</span>
          </div>
        </div>
      ) : (
        <p className="empty-logs-text">Log your weight for {selectedDate} to start your trend chart.</p>
      )}

      <form className="weight-log-form" onSubmit={handleLogWeight}>
        <label htmlFor="weight-checkin-kg" className="sr-only">
          Weight in kg
        </label>
        <input
          id="weight-checkin-kg"
          type="number"
          min="20"
          max="400"
          step="0.1"
          placeholder="Weight (kg)"
          value={weightInput}
          onChange={(e) => setWeightInput(e.target.value)}
          className="input-weight-kg"
        />
        <button type="submit" className="btn-log-weight">
          Log for {formatShortDate(selectedDate)}
        </button>
      </form>

      {error && <p className="weight-error-text">{error}</p>}

      {entries.length > 0 && (
        <div className="weight-history-accordion">
          <button
            type="button"
            className="btn-toggle-logs"
            onClick={() => setShowEntries((s) => !s)}
          >
            {showEntries ? '▲ Hide check-ins' : `▼ View ${entries.length} check-in(s)`}
          </button>
          {showEntries && (
            <ul className="water-entries-list">
              {[...entries].reverse().map((entry) => (
                <li key={entry.id} className="water-entry-item">
                  <span>
                    {formatShortDate(entry.log_date)} — <strong>{entry.weight_kg} kg</strong>
                  </span>
                  <button
                    type="button"
                    className="btn-del-water"
                    onClick={() => handleDeleteEntry(entry.id)}
                    title="Delete check-in"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
