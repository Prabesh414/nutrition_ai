import { useEffect, useState } from 'react';

import { api } from '../api/client';
import type {
  ApiDailySummary,
  ApiFood,
  ApiHistoryPoint,
  ApiMeal,
  ApiProfile,
  ApiRecommendation,
  MealInput,
  MealType,
} from '../api/types';
import { MEAL_TYPES } from '../api/types';
import { AnalyticsBar } from './AnalyticsBar';
import { CustomFoodModal } from './CustomFoodModal';
import { DateNavigator } from './DateNavigator';
import { HydrationCard } from './HydrationCard';
import { LiveActivityCard } from './LiveActivityCard';
import { MealPlanModal } from './MealPlanModal';
import { QuickLogAIModal } from './QuickLogAIModal';
import { Reveal } from './Reveal';
import { SubstitutionModal } from './SubstitutionModal';
import { WeeklyTrendsChart } from './WeeklyTrendsChart';
import { WeightProgressCard } from './WeightProgressCard';

interface DashboardProps {
  profile: ApiProfile | null;
  summary: ApiDailySummary | null;
  recommendations: ApiRecommendation[];
  loadingRecommendations: boolean;
  history: ApiHistoryPoint[];
  loadingHistory: boolean;
  selectedDate: string;
  isToday: boolean;
  error: string | null;
  onPrevDay: () => void;
  onNextDay: () => void;
  onToday: () => void;
  onSelectDate: (date: string) => void;
  onLogMeal: (food: ApiFood, quantity: number, mealType: MealType) => Promise<void>;
  onBatchLog?: (meals: MealInput[]) => Promise<void>;
  onRemoveMeal: (mealId: number) => Promise<void>;
  onOpenActivity: () => void;
}

function percent(value: number, target: number): number {
  if (!target) return 0;
  return Math.min((value / target) * 100, 100);
}

function round(value: number): number {
  return Math.round(value);
}

/** Suggests the meal slot the user is most likely logging right now. */
function suggestedMealType(now: Date = new Date()): MealType {
  const hour = now.getHours();
  if (hour < 11) return 'Breakfast';
  if (hour < 16) return 'Lunch';
  if (hour < 21) return 'Dinner';
  return 'Snack';
}

function MacroBar({
  label,
  consumed,
  target,
  className,
}: {
  label: string;
  consumed: number;
  target: number;
  className: string;
}) {
  const pct = percent(consumed, target);
  return (
    <div className="macro-progress-box">
      <div className="macro-lbl">{label}</div>
      <div className="macro-bar-bg">
        <div className={`macro-bar-fill ${className}`} style={{ height: `${pct}%` }} />
      </div>
      <span className="macro-text">
        {round(consumed)}g / {round(target)}g
      </span>
      <span className="macro-percent">{round(pct)}%</span>
    </div>
  );
}

function LogMealCard({
  onLogMeal,
  selectedDate,
  isToday,
  onOpenQuickLog,
  onOpenCustomFood,
  onOpenSwap,
}: {
  onLogMeal: DashboardProps['onLogMeal'];
  selectedDate: string;
  isToday: boolean;
  onOpenQuickLog: () => void;
  onOpenCustomFood: () => void;
  onOpenSwap: (food: ApiFood) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ApiFood[]>([]);
  const [selected, setSelected] = useState<ApiFood | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [mealType, setMealType] = useState<MealType>(() => suggestedMealType());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Debounced, abortable search so each keystroke does not race the last.
  useEffect(() => {
    if (!query.trim() || selected?.name === query) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .searchFoods(query, controller.signal)
        .then(setResults)
        .catch(() => setResults([]));
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, selected]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || saving) return;

    setSaving(true);
    setMessage(null);
    try {
      await onLogMeal(selected, quantity, mealType);
      setSelected(null);
      setQuery('');
      setQuantity(1);
      setResults([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not log that meal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dashboard-card log-meal-card custom-log-card">
      <div className="card-header-with-badge">
        <div className="card-title-group">
          <span className="card-tag">Custom Entry</span>
          <h3>Log from Food Database</h3>
        </div>
        <div className="card-header-right-actions">
          <button
            type="button"
            className="btn-header-action btn-quicklog-action"
            onClick={onOpenQuickLog}
            title="Type or paste natural meal text"
          >
            💬 AI Quick Log
          </button>
          <button
            type="button"
            className="btn-header-action"
            onClick={onOpenCustomFood}
            title="Create a homemade or local dish"
          >
            + Custom Dish
          </button>
        </div>
      </div>
      <p className="recommendations-intro">
        Search any food item or ingredient to log custom portions for {isToday ? 'today' : selectedDate}.
      </p>
      {message && <p className="form-error">{message}</p>}

      <form onSubmit={handleSubmit} className="log-meal-form">
        <div className="search-food-region">
          <label htmlFor="food-search-input" className="field-label">
            Search Food Name
          </label>
          <div className="input-search-wrap">
            <input
              id="food-search-input"
              type="text"
              className="text-input search-entry-input"
              placeholder="e.g. Oatmeal, Rice, Dal"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(null);
              }}
              autoComplete="off"
            />
          </div>

          {results.length > 0 && !selected && (
            <ul className="search-dropdown-list">
              {results.slice(0, 8).map((food) => (
                <li key={food.id}>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setSelected(food);
                      setQuery(food.name);
                      setResults([]);
                    }}
                  >
                    <div className="dropdown-food-info">
                      <span className="dropdown-food-name">
                        {food.name}
                        {food.is_custom && <span className="custom-food-pill">Custom</span>}
                      </span>
                      <span className="dropdown-food-region">{food.region} • {food.serving_size}</span>
                    </div>
                    <div className="dropdown-food-macros">
                      <span className="dropdown-macro-cal">{round(food.calories)} kcal</span>
                      <span className="dropdown-macro-sub">P: {food.protein}g • C: {food.carbohydrates}g • F: {food.fat}g</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected && (
          <div className="selected-food-preview-card">
            <div className="preview-top-row">
              <div className="preview-info">
                <span className="preview-badge">{selected.region}</span>
                <strong className="preview-name">{selected.name}</strong>
                <span className="preview-serving">Standard size: {selected.serving_size}</span>
              </div>
              <div className="preview-btn-group">
                <button
                  type="button"
                  className="btn-swap-food-action"
                  onClick={() => onOpenSwap(selected)}
                  title="Find smart substitutions for this food"
                >
                  🔄 Find Swaps
                </button>
                <button
                  type="button"
                  className="btn-clear-selection"
                  onClick={() => {
                    setSelected(null);
                    setQuery('');
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="preview-macros-grid">
              <div className="preview-macro-box">
                <span className="macro-box-val">{round(selected.calories * quantity)}</span>
                <span className="macro-box-lbl">Calories</span>
              </div>
              <div className="preview-macro-box">
                <span className="macro-box-val">{round(selected.protein * quantity)}g</span>
                <span className="macro-box-lbl">Protein</span>
              </div>
              <div className="preview-macro-box">
                <span className="macro-box-val">{round(selected.carbohydrates * quantity)}g</span>
                <span className="macro-box-lbl">Carbs</span>
              </div>
              <div className="preview-macro-box">
                <span className="macro-box-val">{round(selected.fat * quantity)}g</span>
                <span className="macro-box-lbl">Fat</span>
              </div>
              <div className="preview-macro-box">
                <span className="macro-box-val">{round(selected.fiber * quantity)}g</span>
                <span className="macro-box-lbl">Fiber</span>
              </div>
            </div>
          </div>
        )}

        <div className="log-form-controls">
          <div className="field-group">
            <label className="field-label">Meal Slot</label>
            <div className="slot-pills-row">
              {MEAL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`slot-pill-btn ${mealType === type ? 'active' : ''}`}
                  onClick={() => setMealType(type)}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="meal-servings-input" className="field-label">
              Servings
            </label>
            <div className="servings-stepper-row">
              <button
                type="button"
                className="btn-stepper"
                disabled={quantity <= 0.25 || saving}
                onClick={() => setQuantity((q) => Math.max(0.25, Math.round((q - 0.25) * 100) / 100))}
              >
                −
              </button>
              <input
                id="meal-servings-input"
                type="number"
                min="0.25"
                max="20"
                step="0.25"
                className="text-input text-input-short text-center"
                value={quantity}
                onChange={(event) => setQuantity(Math.max(0.25, Number(event.target.value) || 1))}
              />
              <button
                type="button"
                className="btn-stepper"
                disabled={quantity >= 20 || saving}
                onClick={() => setQuantity((q) => Math.min(20, Math.round((q + 0.25) * 100) / 100))}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="btn-flat-primary btn-submit-meal"
          disabled={!selected || saving}
        >
          {saving ? 'Logging…' : `Log ${selected ? selected.name : 'Food'} as ${mealType}`}
        </button>
      </form>
    </div>
  );
}

const CUISINE_OPTIONS = ['All', 'South Asian', 'East Asian', 'Western', 'Global'] as const;

function mealToFood(meal: ApiMeal): ApiFood {
  return {
    id: meal.id,
    name: meal.name,
    serving_size: `${meal.quantity} serving(s)`,
    region: 'Global',
    calories: meal.calories,
    protein: meal.protein,
    carbohydrates: meal.carbs,
    fat: meal.fat,
    fiber: meal.fiber,
    sugars: 0,
    is_vegetarian: true,
    is_vegan: false,
  };
}

function RecommendationsCard({
  profile,
  recommendations: initialRecommendations,
  loadingRecommendations: initialLoading,
  selectedDate,
  onLogMeal,
  onOpenMealPlan,
  onOpenSwap,
  isLimitReached,
}: Pick<DashboardProps, 'profile' | 'recommendations' | 'loadingRecommendations' | 'selectedDate' | 'onLogMeal'> & {
  onOpenMealPlan: () => void;
  onOpenSwap: (food: ApiFood) => void;
  isLimitReached?: boolean;
}) {
  const [mealToLog, setMealToLog] = useState<ApiFood | null>(null);
  const [modalSlot, setModalSlot] = useState<MealType>(() => suggestedMealType());
  const [modalQuantity, setModalQuantity] = useState<number>(1);
  const [savingMeal, setSavingMeal] = useState(false);
  const [cuisineFilter, setCuisineFilter] = useState<string>('All');
  const [cuisineRecs, setCuisineRecs] = useState<ApiRecommendation[] | null>(null);
  const [loadingCuisine, setLoadingCuisine] = useState(false);
  const [showOverBudgetSnacks, setShowOverBudgetSnacks] = useState(false);

  // When cuisine filter changes to a specific region, query recommendations within that cuisine
  useEffect(() => {
    if (cuisineFilter === 'All') {
      setCuisineRecs(null);
      return;
    }
    let cancelled = false;
    setLoadingCuisine(true);
    api
      .recommendations({ logDate: selectedDate, cuisine: cuisineFilter })
      .then((res) => {
        if (!cancelled) setCuisineRecs(res.recommendations);
      })
      .catch(() => {
        if (!cancelled) setCuisineRecs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCuisine(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDate, cuisineFilter]);

  const activeRecs = cuisineFilter === 'All' ? initialRecommendations : (cuisineRecs ?? []);
  const isLoading = cuisineFilter === 'All' ? initialLoading : loadingCuisine;

  return (
    <div className="dashboard-card recommendations-card">
      <div className="card-header-with-badge">
        <div className="card-title-group">
          <span className="card-tag recommendation-tag">Personalized</span>
          <h3>Tailored Meal Suggestions</h3>
        </div>
        <div className="card-header-right-actions">
          <button
            type="button"
            className="btn-header-action btn-dayplan-action"
            onClick={onOpenMealPlan}
            title="Generate a balanced full-day meal plan"
          >
            ⚡ AI Day Plan
          </button>
          <span className="pref-badge">
            {profile?.dietary_preference && profile.dietary_preference !== 'None'
              ? `${profile.dietary_preference} • Goal Match`
              : 'Goal Match'}
          </span>
        </div>
      </div>

      {isLimitReached ? (
        <div className="target-reached-banner">
          <div className="target-reached-header">
            <span className="target-reached-pill">Daily Goal Met</span>
            <h4>Daily Calorie Target Completed</h4>
          </div>
          <p className="target-reached-desc">
            You have met your daily calorie target for today. Great job keeping your nutrition on track.
          </p>
          <div className="target-reached-actions">
            <button
              type="button"
              className="btn-toggle-snacks"
              onClick={() => setShowOverBudgetSnacks((val) => !val)}
            >
              {showOverBudgetSnacks ? 'Hide Light Recovery Snacks' : 'Show Light Recovery Snacks'}
            </button>
          </div>
        </div>
      ) : (
        <p className="recommendations-intro">
          Smart food suggestions calculated to match your remaining calories and nutrients for today.
        </p>
      )}

      {(!isLimitReached || showOverBudgetSnacks) && (
        <>
          {isLimitReached && (
            <p className="recovery-snacks-note">
              Light, nutrient-dense options suitable for recovery, hydration, or evening hunger:
            </p>
          )}

          {/* Cuisine filter chips */}
          <div className="cuisine-filter-bar">
            <span className="cuisine-filter-label">Cuisine:</span>
            <div className="cuisine-chips-wrap">
              {CUISINE_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`cuisine-chip ${cuisineFilter === c ? 'active' : ''}`}
                  onClick={() => setCuisineFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="recommended-meals-list">
            {isLoading && (
              <p className="empty-logs-text">Loading {cuisineFilter !== 'All' ? `${cuisineFilter} ` : ''}suggestions…</p>
            )}

            {!isLoading && activeRecs.length === 0 && (
              <p className="empty-logs-text">
                No suggestions matching {cuisineFilter !== 'All' ? `the ${cuisineFilter} filter` : 'your profile'}.
              </p>
            )}

            {!isLoading &&
              activeRecs.map((food) => (
                <div key={food.id} className="recommended-meal-item highlighted-rec-item">
                  <div className="rec-item-header">
                    <div className="rec-title-wrap">
                      <div className="rec-badge-row">
                        <span className="rec-verified-badge">Recommended for You</span>
                        <span className="rec-meal-badge">{food.region}</span>
                      </div>
                      <strong className="rec-name">{food.name}</strong>
                      <span className="rec-portion">Serving: {food.serving_size}</span>
                    </div>
                    <div className="rec-actions-btn-group">
                      <button
                        type="button"
                        className="btn-swap-item"
                        onClick={() => onOpenSwap(food)}
                        title="Find smart substitutions for this food"
                      >
                        🔄 Swap
                      </button>
                      <button
                        type="button"
                        className="btn-log-recommendation"
                        onClick={() => {
                          setMealToLog(food);
                          setModalSlot(suggestedMealType());
                          setModalQuantity(1);
                        }}
                        title={`Log ${food.name}`}
                      >
                        + Log Meal
                      </button>
                    </div>
                  </div>

                  {/* Clear nutrition tags */}
                  <div className="rec-xai-row">
                    <span className="xai-chip match-chip">
                      Target Match {Math.round(food.similarity_score * 100)}%
                    </span>
                    {food.protein >= 15 && (
                      <span className="xai-chip protein-chip">
                        High Protein (+{round(food.protein)}g)
                      </span>
                    )}
                    {food.fiber >= 3 && (
                      <span className="xai-chip fiber-chip">
                        Fiber Rich (+{round(food.fiber)}g)
                      </span>
                    )}
                    {food.is_vegan ? (
                      <span className="xai-chip vegan-chip">Vegan</span>
                    ) : food.is_vegetarian ? (
                      <span className="xai-chip veg-chip">Vegetarian</span>
                    ) : null}
                  </div>

                  <div className="rec-macros-row">
                    <span className="rec-macro-pill cal-pill">{round(food.calories)} kcal</span>
                    <span className="rec-macro-pill prot-pill">P: {food.protein}g</span>
                    <span className="rec-macro-pill carb-pill">C: {food.carbohydrates}g</span>
                    <span className="rec-macro-pill fat-pill">F: {food.fat}g</span>
                    <span className="rec-macro-pill fib-pill">Fib: {food.fiber}g</span>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}

      {/* Modal asking for meal slot and quantity after clicking Log Meal */}
      {mealToLog && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!savingMeal) setMealToLog(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-box log-recommendation-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              onClick={() => setMealToLog(null)}
              disabled={savingMeal}
              aria-label="Close"
            >
              ×
            </button>

            <div className="log-rec-modal-header">
              <span className="log-rec-modal-badge">{mealToLog.region}</span>
              <h3 className="log-rec-modal-title">Log {mealToLog.name}</h3>
              <p className="log-rec-modal-portion">Standard portion: {mealToLog.serving_size}</p>
            </div>

            <div className="log-rec-modal-form">
              <div className="form-field-group">
                <label className="field-label">Select Meal Slot:</label>
                <div className="log-rec-slot-chips">
                  {MEAL_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={`log-rec-slot-chip ${modalSlot === type ? 'active' : ''}`}
                      onClick={() => setModalSlot(type)}
                      disabled={savingMeal}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field-group">
                <label htmlFor="rec-modal-qty" className="field-label">Quantity / Servings:</label>
                <div className="log-rec-qty-stepper">
                  <button
                    type="button"
                    className="btn-stepper"
                    disabled={modalQuantity <= 0.5 || savingMeal}
                    onClick={() => setModalQuantity((q) => Math.max(0.5, Math.round((q - 0.5) * 10) / 10))}
                  >
                    −
                  </button>
                  <input
                    id="rec-modal-qty"
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    className="text-input log-rec-qty-input"
                    value={modalQuantity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val > 0) setModalQuantity(val);
                    }}
                    disabled={savingMeal}
                  />
                  <button
                    type="button"
                    className="btn-stepper"
                    disabled={modalQuantity >= 10 || savingMeal}
                    onClick={() => setModalQuantity((q) => Math.min(10, Math.round((q + 0.5) * 10) / 10))}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="log-rec-macro-preview">
                <div className="rec-preview-col">
                  <span className="rec-preview-val">{Math.round(mealToLog.calories * modalQuantity)}</span>
                  <span className="rec-preview-lbl">kcal</span>
                </div>
                <div className="rec-preview-col">
                  <span className="rec-preview-val">{round(mealToLog.protein * modalQuantity)}g</span>
                  <span className="rec-preview-lbl">Protein</span>
                </div>
                <div className="rec-preview-col">
                  <span className="rec-preview-val">{round(mealToLog.carbohydrates * modalQuantity)}g</span>
                  <span className="rec-preview-lbl">Carbs</span>
                </div>
                <div className="rec-preview-col">
                  <span className="rec-preview-val">{round(mealToLog.fat * modalQuantity)}g</span>
                  <span className="rec-preview-lbl">Fat</span>
                </div>
                <div className="rec-preview-col">
                  <span className="rec-preview-val">{round(mealToLog.fiber * modalQuantity)}g</span>
                  <span className="rec-preview-lbl">Fiber</span>
                </div>
              </div>

              <div className="log-rec-modal-actions">
                <button
                  type="button"
                  className="btn-flat-secondary"
                  onClick={() => setMealToLog(null)}
                  disabled={savingMeal}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-flat-primary"
                  disabled={savingMeal}
                  onClick={async () => {
                    setSavingMeal(true);
                    try {
                      await onLogMeal(mealToLog, modalQuantity, modalSlot);
                      setMealToLog(null);
                    } finally {
                      setSavingMeal(false);
                    }
                  }}
                >
                  {savingMeal ? 'Logging…' : `Log as ${modalSlot}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function Dashboard({
  profile,
  summary,
  recommendations,
  loadingRecommendations,
  history,
  loadingHistory,
  selectedDate,
  isToday,
  error,
  onPrevDay,
  onNextDay,
  onToday,
  onSelectDate,
  onLogMeal,
  onBatchLog,
  onRemoveMeal,
  onOpenActivity,
}: DashboardProps) {
  const [showTrends, setShowTrends] = useState(false);
  const [activeSwapFood, setActiveSwapFood] = useState<ApiFood | null>(null);
  const [showMealPlanModal, setShowMealPlanModal] = useState(false);
  const [showQuickLogModal, setShowQuickLogModal] = useState(false);
  const [showCustomFoodModal, setShowCustomFoodModal] = useState(false);

  const consumed = summary?.consumed ?? { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  const targets = summary?.targets ?? { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  const meals = summary?.meals ?? [];

  const calDiff = targets.calories - consumed.calories;
  // Activity raises the day's allowance, as the mainstream trackers do. The
  // adjustment is shown rather than folded in silently: a goal that moves
  // without saying why reads as a bug.
  const baseTarget = summary?.base_target_calories ?? targets.calories;
  const activityBonus = summary?.activity_bonus_calories ?? 0;

  const handleBatchLogInternal = async (mealsToLog: MealInput[]) => {
    if (onBatchLog) {
      await onBatchLog(mealsToLog);
    } else {
      for (const m of mealsToLog) {
        await onLogMeal(
          {
            id: 0,
            name: m.name,
            serving_size: '1 serving',
            region: 'Global',
            calories: m.calories,
            protein: m.protein,
            carbohydrates: m.carbs,
            fat: m.fat,
            fiber: m.fiber || 0,
            sugars: 0,
            is_vegetarian: true,
            is_vegan: false,
          },
          m.quantity || 1,
          m.meal_type,
        );
      }
    }
  };

  return (
    <div className="dashboard-content-wrapper">
      {/* Date Navigation Bar */}
      <DateNavigator
        selectedDate={selectedDate}
        isToday={isToday}
        onPrevDay={onPrevDay}
        onNextDay={onNextDay}
        onToday={onToday}
        onSelectDate={onSelectDate}
      />

      {/* Analytics, Streak & Export Bar */}
      <Reveal variant="sm">
        <AnalyticsBar onRefreshTrigger={meals.length} />
      </Reveal>

      <div className="dashboard-grid">
        <div className="dashboard-left">
          {/* Each card carries its own index, so the column resolves top to
              bottom instead of the whole grid appearing in one frame. */}
          {/* Health Profile Card */}
          <Reveal className="dashboard-card profile-metrics-card" index={0}>
            <h3>Your Health Profile</h3>
            <div className="profile-stats">
              <div className="stat-box">
                <span className="stat-lbl">BMI</span>
                <span className="stat-val">{profile?.bmi ?? '—'}</span>
              </div>
              <div className="stat-box">
                <span className="stat-lbl">BMR</span>
                <span className="stat-val">{profile?.bmr ?? '—'} kcal</span>
              </div>
              <div className="stat-box">
                <span className="stat-lbl">Daily Budget</span>
                <span className="stat-val">{profile?.target_calories ?? '—'} kcal</span>
              </div>
            </div>
            <div className="profile-details-list">
              <p>
                <strong>Goal:</strong> {profile?.fitness_goal ?? 'Not set'}
              </p>
              <p>
                <strong>Preference:</strong> {profile?.dietary_preference ?? 'Not set'}
              </p>
              <p>
                <strong>Activity Level:</strong> {profile?.activity_level ?? 'Not set'}
              </p>
            </div>
          </Reveal>

          {/* Daily Consumption Progress Card */}
          <Reveal className="dashboard-card progress-card" index={1}>
            <div className="card-header-with-badge">
              <h3>{isToday ? "Today's" : `${selectedDate}`} Progress</h3>
              <span className={`status-pill ${calDiff >= 0 ? 'status-ok' : 'status-over'}`}>
                {calDiff >= 0
                  ? `${round(calDiff)} kcal remaining`
                  : `${round(Math.abs(calDiff))} kcal over target`}
              </span>
            </div>

            {error && <p className="form-error">{error}</p>}

            <div className="metric-progress-wrapper">
              <div className="metric-header">
                <span>Calories</span>
                <span>
                  {round(consumed.calories)} / {round(targets.calories)} kcal
                </span>
              </div>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill cal-fill"
                  style={{ width: `${percent(consumed.calories, targets.calories)}%` }}
                />
                {/* Where the goal would have sat without today's movement, so
                    the raised target is visibly anchored to the base one. */}
                {activityBonus > 0 && (
                  <span
                    className="progress-base-marker"
                    style={{ left: `${percent(baseTarget, targets.calories)}%` }}
                    aria-hidden="true"
                  />
                )}
              </div>
              {activityBonus > 0 && (
                <p className="metric-adjustment">
                  {round(baseTarget)} base
                  <span className="metric-adjustment-plus"> + {round(activityBonus)} earned</span>
                  {' '}from today&rsquo;s activity
                </p>
              )}
            </div>

            <div className="macros-progress-grid macros-4col">
              <MacroBar
                label="Protein"
                consumed={consumed.protein}
                target={targets.protein}
                className="prot-fill"
              />
              <MacroBar
                label="Carbs"
                consumed={consumed.carbs}
                target={targets.carbs}
                className="carb-fill"
              />
              <MacroBar
                label="Fat"
                consumed={consumed.fat}
                target={targets.fat}
                className="fat-fill"
              />
              <MacroBar
                label="Fiber"
                consumed={consumed.fiber}
                target={targets.fiber}
                className="fib-fill"
              />
            </div>

            <div className="trends-toggle-wrap">
              <button
                type="button"
                className="btn-toggle-trends"
                onClick={() => setShowTrends((val) => !val)}
              >
                {showTrends ? 'Hide 7-Day Analytics ▲' : 'Show 7-Day Nutrition Analytics ▼'}
              </button>
            </div>
          </Reveal>

          {/* Expandable 7-Day Trends Chart. Keyed so expanding it replays the
              entrance rather than snapping the chart into place. */}
          {showTrends && (
            <Reveal key="trends" variant="sm">
              <WeeklyTrendsChart history={history} loading={loadingHistory} />
            </Reveal>
          )}

          {/* Live smart-watch activity */}
          <Reveal index={2}>
            <LiveActivityCard onOpenActivity={onOpenActivity} />
          </Reveal>

          {/* Daily Hydration Card */}
          <Reveal index={3}>
            <HydrationCard selectedDate={selectedDate} isToday={isToday} />
          </Reveal>

          {/* Weight Progress Tracker */}
          <Reveal index={4}>
            <WeightProgressCard
              selectedDate={selectedDate}
              currentWeight={profile ? profile.weight : null}
            />
          </Reveal>
        </div>

        <div className="dashboard-right">
          {/* Recommendations Card */}
          <Reveal index={0}>
            <RecommendationsCard
            profile={profile}
            recommendations={recommendations}
            loadingRecommendations={loadingRecommendations}
            selectedDate={selectedDate}
            onLogMeal={onLogMeal}
            onOpenMealPlan={() => setShowMealPlanModal(true)}
            onOpenSwap={(f) => setActiveSwapFood(f)}
              isLimitReached={targets.calories > 0 && consumed.calories >= targets.calories}
            />
          </Reveal>

          {/* Log Meal Card */}
          <Reveal index={1}>
            <LogMealCard
            onLogMeal={onLogMeal}
            selectedDate={selectedDate}
            isToday={isToday}
            onOpenQuickLog={() => setShowQuickLogModal(true)}
              onOpenCustomFood={() => setShowCustomFoodModal(true)}
              onOpenSwap={(f) => setActiveSwapFood(f)}
            />
          </Reveal>

          {/* Meal Log List */}
          <Reveal className="dashboard-card meal-history-card" index={2}>
            <div className="card-header-with-badge">
              <h3>{isToday ? "Today's" : `${selectedDate}`} Meal Log</h3>
              <span className="meal-count-badge">{meals.length} meal(s)</span>
            </div>

            {meals.length > 0 ? (
              <div className="logged-meals-list">
                {meals.map((meal) => (
                  <div key={meal.id} className="logged-meal-item">
                    <div className="meal-details">
                      <span className="meal-title-name">{meal.name}</span>
                      <span className="meal-meta">
                        {meal.meal_type} • {meal.quantity} serving(s)
                      </span>
                    </div>
                    <div className="meal-macros-summary">
                      <span className="meal-macro-pill cal-pill">{round(meal.calories)} kcal</span>
                      <button
                        type="button"
                        className="btn-swap-logged"
                        onClick={() => setActiveSwapFood(mealToFood(meal))}
                        title="Find smart healthy swaps for this meal"
                      >
                        🔄
                      </button>
                      <button
                        className="btn-remove-meal"
                        onClick={() => void onRemoveMeal(meal.id)}
                        aria-label={`Remove ${meal.name}`}
                        title="Remove meal"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-logs-text">
                No meals logged for {isToday ? 'today' : selectedDate} yet. Use the form above or AI quick log to
                track a meal.
              </p>
            )}
          </Reveal>
        </div>
      </div>

      {/* Modals */}
      {activeSwapFood && (
        <SubstitutionModal
          food={activeSwapFood}
          onClose={() => setActiveSwapFood(null)}
          onLogSwap={onLogMeal}
          defaultMealType={suggestedMealType()}
        />
      )}

      {showMealPlanModal && (
        <MealPlanModal
          selectedDate={selectedDate}
          onClose={() => setShowMealPlanModal(false)}
          onBatchLog={handleBatchLogInternal}
        />
      )}

      {showQuickLogModal && (
        <QuickLogAIModal
          selectedDate={selectedDate}
          onClose={() => setShowQuickLogModal(false)}
          onBatchLog={handleBatchLogInternal}
          defaultMealType={suggestedMealType()}
        />
      )}

      {showCustomFoodModal && (
        <CustomFoodModal
          onClose={() => setShowCustomFoodModal(false)}
          onLogFood={onLogMeal}
          defaultMealType={suggestedMealType()}
        />
      )}
    </div>
  );
}
