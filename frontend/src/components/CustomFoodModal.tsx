import { useEffect, useState } from 'react';

import { api } from '../api/client';
import type { ApiFood, MealType } from '../api/types';
import { useToast } from '../hooks/useToast';

interface CustomFoodModalProps {
  onClose: () => void;
  onCreated?: (food: ApiFood) => void;
  onLogFood: (food: ApiFood, quantity: number, mealType: MealType) => Promise<void>;
  defaultMealType?: MealType;
  initialName?: string;
}

type DietOption = 'vegetarian' | 'vegan' | 'non-veg';

export function CustomFoodModal({
  onClose,
  onCreated,
  onLogFood,
  defaultMealType = 'Lunch',
  initialName = '',
}: CustomFoodModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState(initialName);
  const [servingSize, setServingSize] = useState('1 serving');
  const [region, setRegion] = useState('Custom');
  const [calories, setCalories] = useState('250');
  const [protein, setProtein] = useState('10');
  const [carbs, setCarbs] = useState('30');
  const [fat, setFat] = useState('8');
  const [fiber, setFiber] = useState('3');
  const [diet, setDiet] = useState<DietOption>('vegetarian');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customFoods, setCustomFoods] = useState<ApiFood[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .listCustomFoods()
      .then((items) => {
        if (active) setCustomFoods(items);
      })
      .catch(() => {
        if (active) setCustomFoods([]);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a dish name.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const created = await api.createCustomFood({
        name: trimmed,
        serving_size: servingSize.trim() || '1 serving',
        region: region.trim() || 'Custom',
        calories: Math.max(0, Number(calories) || 0),
        protein: Math.max(0, Number(protein) || 0),
        carbohydrates: Math.max(0, Number(carbs) || 0),
        fat: Math.max(0, Number(fat) || 0),
        fiber: Math.max(0, Number(fiber) || 0),
        is_vegetarian: diet !== 'non-veg',
        is_vegan: diet === 'vegan',
      });
      setCustomFoods((prev) => [created, ...prev]);
      setName('');
      showToast(`Saved "${created.name}" to your catalogue`, 'success');
      onCreated?.(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save custom dish.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (food: ApiFood) => {
    const snapshot = customFoods;
    setCustomFoods((prev) => prev.filter((item) => item.id !== food.id));
    try {
      await api.deleteCustomFood(food.id);
      showToast(`Removed "${food.name}"`, 'info');
    } catch {
      setCustomFoods(snapshot);
      showToast('Could not remove custom dish.', 'error');
    }
  };

  const handleLog = async (food: ApiFood) => {
    try {
      await onLogFood(food, 1, defaultMealType);
      onClose();
    } catch {
      // Handled by caller/toast
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-box custom-food-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <div className="quick-log-header">
          <span className="quick-log-badge">🍽️ Personal Catalogue</span>
          <h3 className="modal-title">Create Homemade / Local Dish</h3>
          <p className="modal-subtitle">
            Save custom recipes with macros so you can search and log them anytime.
          </p>
        </div>

        <form onSubmit={handleCreate} className="custom-food-form">
          <div className="custom-food-grid">
            <label className="custom-food-field custom-food-wide">
              <span className="field-label">Dish Name</span>
              <input
                type="text"
                className="text-input"
                placeholder="e.g. Mom's Dal Bhat, Homemade Momo"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Serving Size</span>
              <input
                type="text"
                className="text-input"
                value={servingSize}
                onChange={(e) => setServingSize(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Cuisine / Tag</span>
              <input
                type="text"
                className="text-input"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Calories (kcal)</span>
              <input
                type="number"
                min="0"
                max="5000"
                step="1"
                className="text-input"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Protein (g)</span>
              <input
                type="number"
                min="0"
                max="500"
                step="0.1"
                className="text-input"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Carbs (g)</span>
              <input
                type="number"
                min="0"
                max="500"
                step="0.1"
                className="text-input"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Fat (g)</span>
              <input
                type="number"
                min="0"
                max="500"
                step="0.1"
                className="text-input"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Fiber (g)</span>
              <input
                type="number"
                min="0"
                max="200"
                step="0.1"
                className="text-input"
                value={fiber}
                onChange={(e) => setFiber(e.target.value)}
              />
            </label>

            <label className="custom-food-field">
              <span className="field-label">Dietary Type</span>
              <select
                className="text-input"
                value={diet}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'vegan' || val === 'vegetarian' || val === 'non-veg') {
                    setDiet(val);
                  }
                }}
              >
                <option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="non-veg">Non-Vegetarian</option>
              </select>
            </label>
          </div>

          {error && <p className="form-error">{error}</p>}

          <div className="custom-food-actions">
            <button type="submit" className="btn-flat-primary" disabled={saving}>
              {saving ? 'Saving…' : '+ Save to My Catalogue'}
            </button>
          </div>
        </form>

        <div className="custom-food-saved-section">
          <h4>Your Saved Dishes ({customFoods.length})</h4>
          {loadingList ? (
            <p className="empty-logs-text">Loading your dishes…</p>
          ) : customFoods.length === 0 ? (
            <p className="empty-logs-text">No custom dishes saved yet.</p>
          ) : (
            <ul className="custom-food-list">
              {customFoods.map((item) => (
                <li key={item.id} className="custom-food-row">
                  <div className="custom-food-info">
                    <strong>{item.name}</strong>
                    <span>
                      P {item.protein}g • C {item.carbohydrates}g • F {item.fat}g ({item.serving_size})
                    </span>
                  </div>
                  <div className="custom-food-row-btns">
                    <span className="meal-macro-pill cal-pill">{Math.round(item.calories)} kcal</span>
                    <button
                      type="button"
                      className="btn-log-custom-item"
                      onClick={() => void handleLog(item)}
                    >
                      + Log
                    </button>
                    <button
                      type="button"
                      className="btn-remove-meal"
                      onClick={() => void handleDelete(item)}
                      title="Delete custom dish"
                      aria-label={`Delete ${item.name}`}
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
