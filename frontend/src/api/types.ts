/** Response shapes returned by the FastAPI backend (snake_case, as sent). */

export type Gender = 'Male' | 'Female' | 'Other';
export type ActivityLevel = 'Sedentary' | 'Lightly Active' | 'Moderately Active' | 'Very Active';
export type FitnessGoal = 'Lose Weight' | 'Maintain Weight' | 'Gain Weight';
export type DietaryPreference = 'None' | 'Vegetarian' | 'Vegan';
export type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export const ACTIVITY_LEVELS: readonly ActivityLevel[] = [
  'Sedentary', 'Lightly Active', 'Moderately Active', 'Very Active',
];
export const FITNESS_GOALS: readonly FitnessGoal[] = [
  'Lose Weight', 'Maintain Weight', 'Gain Weight',
];
export const DIETARY_PREFERENCES: readonly DietaryPreference[] = [
  'None', 'Vegetarian', 'Vegan',
];
export const MEAL_TYPES: readonly MealType[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

export interface ApiProfile {
  age: number;
  gender: Gender;
  height: number;
  weight: number;
  activity_level: ActivityLevel;
  fitness_goal: FitnessGoal;
  dietary_preference: DietaryPreference;
  profile_image_url: string | null;
  bmi: number;
  bmr: number;
  target_calories: number;
  target_protein: number;
  target_carbs: number;
  target_fat: number;
}

export interface ApiUser {
  id: number;
  username: string | null;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  email: string;
  profile: ApiProfile | null;
}

export interface ApiAuthResponse {
  access_token: string;
  token_type: 'bearer';
  user: ApiUser;
}

export interface ApiMeal {
  id: number;
  name: string;
  quantity: number;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  log_date: string;
}

export interface ApiNutrientTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface ApiDailySummary {
  log_date: string;
  consumed: ApiNutrientTotals;
  /** Already includes `activity_bonus_calories`. */
  targets: ApiNutrientTotals;
  remaining: ApiNutrientTotals;
  meals: ApiMeal[];
  /** The goal before activity was counted. */
  base_target_calories: number;
  /** Credited active energy, already discounted from the raw burn. */
  activity_bonus_calories: number;
}

export interface ApiFood {
  id: number;
  name: string;
  serving_size: string;
  region: string;
  calories: number;
  fat: number;
  carbohydrates: number;
  protein: number;
  fiber: number;
  sugars: number;
  is_vegetarian: boolean;
  is_vegan: boolean;
  is_custom?: boolean;
}

export interface CustomFoodInput {
  name: string;
  serving_size?: string;
  region?: string;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber?: number;
  sugars?: number;
  is_vegetarian?: boolean;
  is_vegan?: boolean;
}

export interface ApiRecommendation extends ApiFood {
  similarity_score: number;
}

export interface ApiDailyTargets {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface ApiRecommendationsResponse {
  daily_targets: ApiDailyTargets;
  consumed_today: ApiDailyTargets;
  next_meal_targets: ApiDailyTargets;
  recommendations: ApiRecommendation[];
}

export interface ApiChatResponse {
  reply: string;
  source: 'llm' | 'rules';
  logged_meals?: ApiMeal[];
}

export interface ApiHistoryPoint {
  date: string;
  calories_consumed: number;
  calories_target: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  meal_count: number;
}

export interface ApiHistoryResponse {
  days: ApiHistoryPoint[];
}


export interface ProfileInput {
  age: number;
  gender: Gender;
  height: number;
  weight: number;
  activity_level: ActivityLevel;
  fitness_goal: FitnessGoal;
  dietary_preference: DietaryPreference;
  profile_image_url?: string | null;
}

export interface MealInput {
  name: string;
  quantity?: number;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  log_date?: string;
}

export interface ApiWaterLog {
  id: number;
  amount_ml: number;
  log_date: string;
  logged_at: string | null;
}

export interface ApiWaterSummary {
  log_date: string;
  total_ml: number;
  target_ml: number;
  progress_pct: number;
  logs: ApiWaterLog[];
}

export interface WaterInput {
  amount_ml: number;
  log_date?: string;
}

export interface ApiWeightLog {
  id: number;
  weight_kg: number;
  log_date: string;
  note: string | null;
  logged_at: string | null;
}

export interface ApiWeightHistory {
  period_days: number;
  current_weight_kg: number | null;
  start_weight_kg: number | null;
  change_kg: number;
  entries: ApiWeightLog[];
}

export interface WeightInput {
  weight_kg: number;
  log_date?: string;
  note?: string;
}

export interface ApiAnalyticsSummary {
  period_days: number;
  streak_days: number;
  avg_calories: number;
  avg_protein_g: number;
  avg_carbs_g: number;
  avg_fat_g: number;
  avg_fiber_g: number;
  adherence_score_pct: number;
  days_logged: number;
  total_meals_logged: number;
  total_water_ml: number;
}

export interface ApiQuickLogItem {
  name: string;
  quantity: number;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidence: number;
}

export interface ApiQuickLogResponse {
  parsed_items: ApiQuickLogItem[];
  summary_note?: string;
  source: 'llm' | 'heuristic';
}

export interface ApiSubstitutionItem {
  food: ApiFood;
  original_food_name: string;
  serving_multiplier: number;
  adjusted_serving_size: string;
  adjusted_calories: number;
  adjusted_protein: number;
  adjusted_carbs: number;
  adjusted_fat: number;
  adjusted_fiber: number;
  match_score: number;
  reason: string;
}

export interface ApiSubstitutionResponse {
  original_food_id: number;
  original_food_name: string;
  substitutions: ApiSubstitutionItem[];
}

export interface ApiMealPlanSlotItem {
  food: ApiFood;
  servings: number;
  adjusted_serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface ApiMealPlanSlot {
  meal_type: MealType;
  target_calories: number;
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  total_fiber: number;
  items: ApiMealPlanSlotItem[];
}

export interface ApiMealPlanResponse {
  target_calories: number;
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  total_fiber: number;
  adherence_pct: number;
  slots: ApiMealPlanSlot[];
  ai_tips?: string;
}


/* ---------------------------------------------------------------------------
 * Live activity tracking (wearables)
 * ------------------------------------------------------------------------ */

export type ActivityState = 'sleep' | 'rest' | 'light' | 'walk' | 'workout';

export interface ApiDevicePreset {
  key: string;
  vendor: string;
  model_name: string;
  description: string;
}

export interface ApiWearableDevice {
  id: number;
  preset_key: string;
  vendor: string;
  model_name: string;
  /** No vendor SDK is integrated: everything this app pairs is simulated. */
  is_mock: boolean;
  is_active: boolean;
  battery_pct: number;
  last_synced_at: string | null;
  connected_at: string | null;
}

export interface ApiActivitySample {
  minute_of_day: number;
  recorded_at: string;
  activity_state: ActivityState;
  heart_rate_bpm: number;
  steps: number;
  calories_burned: number;
  distance_km: number;
  spo2_pct: number;
}

export interface ApiWorkoutSession {
  name: string;
  started_at: string;
  ended_at: string;
  duration_minutes: number;
  calories_burned: number;
  avg_heart_rate: number;
  peak_heart_rate: number;
  distance_km: number;
  steps: number;
}

export interface ApiActivityGoals {
  steps: number;
  active_calories: number;
  exercise_minutes: number;
  sleep_hours: number;
}

export interface ApiHeartRateZone {
  name: string;
  min_bpm: number;
  max_bpm: number;
  /** Minutes spent in this zone across the day. */
  minutes: number;
}

export interface ApiActivitySummary {
  log_date: string;
  device: ApiWearableDevice | null;
  steps: number;
  distance_km: number;
  total_calories_burned: number;
  active_calories_burned: number;
  active_minutes: number;
  exercise_minutes: number;
  stand_hours: number;
  avg_heart_rate: number;
  resting_heart_rate: number;
  max_heart_rate: number;
  avg_spo2_pct: number;
  sleep_hours: number;
  sleep_quality_pct: number;
  sample_count: number;
  last_sample_at: string | null;
  goals: ApiActivityGoals;
  hourly_steps: number[];
  hourly_heart_rate: number[];
  hourly_distance_km: number[];
  hourly_hr_min: number[];
  hourly_hr_max: number[];
  hourly_active_calories: number[];
  /** Dominant activity state per hour, keyed as in `ApiActivitySample`. */
  hourly_state: string[];
  max_heart_rate_estimated: number;
  hr_zones: ApiHeartRateZone[];
  workouts: ApiWorkoutSession[];
}

export interface ApiLiveActivity {
  connected: boolean;
  device: ApiWearableDevice | null;
  is_live: boolean;
  server_time: string;
  log_date: string;
  heart_rate_bpm: number;
  activity_state: ActivityState;
  activity_label: string;
  steps_today: number;
  active_calories_today: number;
  distance_km_today: number;
  exercise_minutes_today: number;
  spo2_pct: number;
  heart_rate_zone: string;
  goals: ApiActivityGoals | null;
  recent_heart_rates: number[];
}

export interface ApiActivityHistoryPoint {
  date: string;
  steps: number;
  active_calories_burned: number;
  exercise_minutes: number;
  sleep_hours: number;
  resting_heart_rate: number;
  avg_heart_rate: number;
  distance_km: number;
}

export interface ApiActivityHistory {
  period_days: number;
  avg_steps: number;
  avg_active_calories: number;
  avg_sleep_hours: number;
  total_exercise_minutes: number;
  days: ApiActivityHistoryPoint[];
}

export interface ApiActivityInsight {
  log_date: string;
  has_device: boolean;
  base_target_calories: number;
  active_calories_burned: number;
  credited_calories: number;
  adjusted_target_calories: number;
  consumed_calories: number;
  remaining_calories: number;
  extra_protein_g: number;
  extra_water_ml: number;
  readiness_score: number;
  readiness_label: string;
  headline: string;
  tips: string[];
}

export interface ApiActivitySync {
  device: ApiWearableDevice;
  synced_days: number;
  samples_written: number;
  summary: ApiActivitySummary;
}
