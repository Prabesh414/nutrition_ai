import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api/client';
import type { ApiWaterLog, ApiWaterSummary } from '../api/types';
import { useToast } from '../hooks/useToast';

interface HydrationCardProps {
  selectedDate: string;
  isToday: boolean;
}

const DEFAULT_TARGET_ML = 2500;

function computeProgressPct(totalMl: number, targetMl: number): number {
  if (targetMl <= 0) return 0;
  return Math.round(Math.min(100, (totalMl / targetMl) * 100) * 10) / 10;
}

function applyLogsUpdate(
  prev: ApiWaterSummary | null,
  selectedDate: string,
  updater: (logs: ApiWaterLog[]) => ApiWaterLog[],
): ApiWaterSummary {
  const targetMl = prev?.target_ml ?? DEFAULT_TARGET_ML;
  const nextLogs = updater(prev?.logs ?? []);
  const totalMl = Math.round(nextLogs.reduce((sum, item) => sum + item.amount_ml, 0) * 10) / 10;
  return {
    log_date: prev?.log_date ?? selectedDate,
    total_ml: totalMl,
    target_ml: targetMl,
    progress_pct: computeProgressPct(totalMl, targetMl),
    logs: nextLogs,
  };
}

export function HydrationCard({ selectedDate, isToday }: HydrationCardProps) {
  const { showToast } = useToast();
  const [summary, setSummary] = useState<ApiWaterSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [customMl, setCustomMl] = useState<number>(300);
  const [showCustom, setShowCustom] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const activeDateRef = useRef(selectedDate);
  const nextTempIdRef = useRef(-1);

  useEffect(() => {
    activeDateRef.current = selectedDate;
  }, [selectedDate]);

  const loadWater = useCallback(async () => {
    const requestDate = selectedDate;
    try {
      setLoading(true);
      const data = await api.getWaterSummary(requestDate);
      if (activeDateRef.current === requestDate) {
        setSummary(data);
      }
    } catch {
      // Non-fatal if water fails to load
    } finally {
      if (activeDateRef.current === requestDate) {
        setLoading(false);
      }
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadWater();
  }, [loadWater]);

  const handleAddWater = async (amount: number) => {
    const requestDate = selectedDate;
    const tempId = nextTempIdRef.current;
    nextTempIdRef.current -= 1;

    const optimisticLog: ApiWaterLog = {
      id: tempId,
      amount_ml: amount,
      log_date: requestDate,
      logged_at: null,
    };

    setShowCustom(false);
    let reachedGoal = false;
    setSummary((prev) => {
      const next = applyLogsUpdate(prev, requestDate, (logs) => [optimisticLog, ...logs]);
      reachedGoal = (prev?.progress_pct ?? 0) < 100 && next.progress_pct >= 100;
      return next;
    });
    showToast(
      reachedGoal ? `🎉 +${amount} ml — Daily hydration goal reached!` : `Added +${amount} ml water`,
      'success',
    );

    try {
      const created = await api.addWaterLog(amount, requestDate);
      if (activeDateRef.current === requestDate) {
        setSummary((prev) =>
          applyLogsUpdate(prev, requestDate, (logs) =>
            logs.map((item) => (item.id === tempId ? created : item)),
          ),
        );
      }
    } catch {
      if (activeDateRef.current === requestDate) {
        setSummary((prev) =>
          applyLogsUpdate(prev, requestDate, (logs) => logs.filter((item) => item.id !== tempId)),
        );
        showToast('Could not save water entry', 'error');
      }
    }
  };

  const handleDeleteLog = async (id: number) => {
    if (id < 0) return;
    const requestDate = selectedDate;
    let removed: ApiWaterLog | undefined;

    setSummary((prev) => {
      removed = prev?.logs.find((item) => item.id === id);
      return applyLogsUpdate(prev, requestDate, (logs) => logs.filter((item) => item.id !== id));
    });

    try {
      await api.deleteWaterLog(id);
      showToast('Removed water entry', 'info');
    } catch {
      const restoreItem = removed;
      if (activeDateRef.current === requestDate && restoreItem) {
        setSummary((prev) =>
          applyLogsUpdate(prev, requestDate, (logs) => [restoreItem, ...logs]),
        );
        showToast('Could not remove water entry', 'error');
      }
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset water logged for this day?')) return;
    const requestDate = selectedDate;
    let snapshot: ApiWaterSummary | null = null;

    setSummary((prev) => {
      snapshot = prev;
      return applyLogsUpdate(prev, requestDate, () => []);
    });

    try {
      await api.resetWaterDay(requestDate);
      showToast('Reset water log for the day', 'info');
    } catch {
      if (activeDateRef.current === requestDate && snapshot) {
        setSummary(snapshot);
        showToast('Could not reset water log', 'error');
      }
    }
  };

  const totalMl = summary?.total_ml ?? 0;
  const targetMl = summary?.target_ml ?? DEFAULT_TARGET_ML;
  const progressPct = summary?.progress_pct ?? computeProgressPct(totalMl, targetMl);
  const glasses = Math.round((totalMl / 250) * 10) / 10;

  return (
    <div className="hydration-card dash-card">
      <div className="card-header-row">
        <div>
          <h2 className="dash-card-title">💧 Daily Hydration Tracker</h2>
          <p className="card-subtitle">
            {isToday ? "Today's fluid intake & hydration goal" : `Fluid intake on ${selectedDate}`}
          </p>
        </div>
        {summary && summary.logs.length > 0 && (
          <button
            type="button"
            className="btn-text-action"
            onClick={handleReset}
            title="Reset water intake for this day"
          >
            ↺ Reset
          </button>
        )}
      </div>

      <div className="hydration-body">
        {/* Visual Water Gauge */}
        <div className="hydration-visual-wrap">
          <div className="water-glass">
            <div
              className="water-fill"
              style={{ height: `${Math.min(100, progressPct)}%` }}
            >
              <div className="water-wave" />
            </div>
            <div className="water-glass-overlay">
              <span className="water-pct-text">{progressPct}%</span>
            </div>
          </div>

          <div className="hydration-stats">
            <div className="hydration-metric-main">
              <span className="hydration-current-num">{totalMl.toLocaleString()}</span>
              <span className="hydration-target-unit"> / {targetMl.toLocaleString()} ml</span>
            </div>
            <p className="hydration-glasses-text">
              Approx. <strong>{glasses}</strong> standard glasses (250 ml each)
            </p>
            <div className="hydration-status-badge">
              {progressPct >= 100 ? (
                <span className="badge-hydrated">🎉 Hydration Goal Achieved!</span>
              ) : (
                <span className="badge-pending">
                  {(targetMl - totalMl).toLocaleString()} ml to reach your daily goal
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Log Buttons */}
        <div className="hydration-quick-actions">
          <span className="quick-action-label">Quick Add:</span>
          <div className="quick-btn-row">
            <button
              type="button"
              className="btn-water-quick"
              disabled={loading}
              onClick={() => handleAddWater(250)}
            >
              +250 ml <span>(Cup)</span>
            </button>
            <button
              type="button"
              className="btn-water-quick"
              disabled={loading}
              onClick={() => handleAddWater(500)}
            >
              +500 ml <span>(Bottle)</span>
            </button>
            <button
              type="button"
              className="btn-water-quick"
              disabled={loading}
              onClick={() => handleAddWater(750)}
            >
              +750 ml <span>(Large)</span>
            </button>
            <button
              type="button"
              className="btn-water-quick custom-toggle"
              disabled={loading}
              onClick={() => setShowCustom((s) => !s)}
            >
              + Custom
            </button>
          </div>
        </div>

        {/* Custom Input */}
        {showCustom && (
          <div className="hydration-custom-form">
            <label htmlFor="custom-water-ml" className="field-label">Custom amount (ml):</label>
            <div className="custom-input-row">
              <input
                id="custom-water-ml"
                type="number"
                min="50"
                max="3000"
                step="50"
                value={customMl}
                onChange={(e) => setCustomMl(Math.max(50, Number(e.target.value)))}
                className="input-water-custom"
              />
              <button
                type="button"
                className="btn-save-water"
                disabled={customMl <= 0}
                onClick={() => handleAddWater(customMl)}
              >
                Log {customMl} ml
              </button>
            </div>
          </div>
        )}

        {/* Logs Accordion */}
        {summary && summary.logs.length > 0 && (
          <div className="hydration-logs-accordion">
            <button
              type="button"
              className="btn-toggle-logs"
              onClick={() => setShowLogs((s) => !s)}
            >
              {showLogs ? '▲ Hide today’s entries' : `▼ View ${summary.logs.length} logged entries`}
            </button>

            {showLogs && (
              <ul className="water-entries-list">
                {summary.logs.map((log) => (
                  <li key={log.id} className="water-entry-item">
                    <span>💧 +{log.amount_ml} ml</span>
                    <button
                      type="button"
                      className="btn-del-water"
                      onClick={() => handleDeleteLog(log.id)}
                      title="Delete entry"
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
    </div>
  );
}
