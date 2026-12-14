"""Pydantic request/response models.

Every inbound field is bounded. Derived values (BMI, BMR, macro targets) are
response-only: the server computes them from the profile so a client cannot
store arbitrary nutrition targets.
"""
from datetime import date, datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from backend.config import MAX_PROFILE_IMAGE_BYTES

Gender = Literal["Male", "Female", "Other"]
ActivityLevel = Literal["Sedentary", "Lightly Active", "Moderately Active", "Very Active"]
FitnessGoal = Literal["Lose Weight", "Maintain Weight", "Gain Weight"]
DietaryPreference = Literal["None", "Vegetarian", "Vegan"]
MealType = Literal["Breakfast", "Lunch", "Dinner", "Snack"]

Password = Annotated[str, Field(min_length=8, max_length=128)]
PersonName = Annotated[str, Field(min_length=1, max_length=100)]


class RegisterRequest(BaseModel):
    first_name: PersonName
    middle_name: Optional[Annotated[str, Field(max_length=100)]] = None
    last_name: PersonName
    email: EmailStr
    password: Password

    @field_validator("first_name", "last_name", "middle_name")
    @classmethod
    def _strip(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None

    @field_validator("first_name", "last_name")
    @classmethod
    def _required(cls, value: Optional[str]) -> str:
        if not value:
            raise ValueError("must not be blank")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(min_length=1, max_length=128)]


class ProfileUpsertRequest(BaseModel):
    """Raw physical inputs. All derived targets are computed server-side."""

    age: Annotated[int, Field(ge=13, le=120)] = 25
    gender: Gender = "Male"
    height: Annotated[float, Field(gt=50, le=280, description="centimetres")] = 175
    weight: Annotated[float, Field(gt=20, le=500, description="kilograms")] = 70
    activity_level: ActivityLevel = "Moderately Active"
    fitness_goal: FitnessGoal = "Maintain Weight"
    dietary_preference: DietaryPreference = "None"
    profile_image_url: Optional[str] = None

    @field_validator("profile_image_url")
    @classmethod
    def _bounded_image(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        if len(value.encode("utf-8")) > MAX_PROFILE_IMAGE_BYTES:
            raise ValueError(
                f"profile image must be at most {MAX_PROFILE_IMAGE_BYTES // 1024} KB; "
                "compress or resize before upload"
            )
        return value


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    age: int
    gender: str
    height: float
    weight: float
    activity_level: str
    fitness_goal: str
    dietary_preference: str
    profile_image_url: Optional[str] = None
    bmi: float
    bmr: float
    target_calories: float
    target_protein: float
    target_carbs: float
    target_fat: float


class MealLogCreate(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=255)]
    quantity: Annotated[float, Field(gt=0, le=100)] = 1.0
    meal_type: MealType = "Breakfast"
    calories: Annotated[float, Field(ge=0, le=20000)] = 0.0
    protein: Annotated[float, Field(ge=0, le=2000)] = 0.0
    carbs: Annotated[float, Field(ge=0, le=2000)] = 0.0
    fat: Annotated[float, Field(ge=0, le=2000)] = 0.0
    fiber: Annotated[float, Field(ge=0, le=500)] = 0.0
    # The client's local calendar day; defaults to the server's date.
    log_date: Optional[date] = None


class MealLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    quantity: float
    meal_type: str
    calories: float
    protein: float
    carbs: float
    fat: float
    fiber: float
    log_date: date


class NutrientTotals(BaseModel):
    calories: float
    protein: float
    carbs: float
    fat: float
    fiber: float


class DailySummaryResponse(BaseModel):
    log_date: date
    consumed: NutrientTotals
    #: Already includes `activity_bonus_calories`. Clients show this figure.
    targets: NutrientTotals
    remaining: NutrientTotals
    meals: list[MealLogResponse]
    #: The target before any activity was counted, so the adjustment can be
    #: itemised rather than silently folded in. Every mainstream tracker that
    #: moves the goal with activity shows the adjustment as its own line;
    #: a goal that changes with no stated reason reads as a bug.
    base_target_calories: float = 0.0
    #: Credited active energy: `max(0, active - floor) * factor`. Discounted
    #: deliberately -- wearable burn estimates run optimistic, and ours are
    #: simulated, so the full figure is never granted.
    activity_bonus_calories: float = 0.0


class DailyHistoryPoint(BaseModel):
    date: date
    calories_consumed: float
    calories_target: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float
    meal_count: int


class HistoryResponse(BaseModel):
    days: list[DailyHistoryPoint]



class UserResponse(BaseModel):
    id: int
    username: Optional[str] = None
    first_name: Optional[str] = None
    middle_name: Optional[str] = None
    last_name: Optional[str] = None
    email: str
    profile: Optional[ProfileResponse] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserResponse


class FoodResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    serving_size: str
    region: str
    calories: float
    fat: float
    carbohydrates: float
    protein: float
    fiber: float
    sugars: float
    is_vegetarian: bool
    is_vegan: bool
    is_custom: bool = False


class CustomFoodCreate(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=120)]
    serving_size: Annotated[str, Field(min_length=1, max_length=64)] = "1 serving"
    region: Annotated[str, Field(min_length=1, max_length=32)] = "Custom"
    calories: Annotated[float, Field(ge=0.0, le=5000.0)]
    protein: Annotated[float, Field(ge=0.0, le=500.0)] = 0.0
    carbohydrates: Annotated[float, Field(ge=0.0, le=500.0)] = 0.0
    fat: Annotated[float, Field(ge=0.0, le=500.0)] = 0.0
    fiber: Annotated[float, Field(ge=0.0, le=200.0)] = 0.0
    sugars: Annotated[float, Field(ge=0.0, le=500.0)] = 0.0
    is_vegetarian: bool = True
    is_vegan: bool = False


class RecommendationResponse(FoodResponse):
    similarity_score: float = Field(ge=0.0, le=1.0)


class DailyTargets(BaseModel):
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float


class PersonalizedRecommendationsResponse(BaseModel):
    daily_targets: DailyTargets
    consumed_today: DailyTargets
    next_meal_targets: DailyTargets
    recommendations: list[RecommendationResponse]


class ChatRequest(BaseModel):
    message: Annotated[str, Field(min_length=1, max_length=2000)]
    log_date: Optional[date] = None


class ChatResponse(BaseModel):
    reply: str
    source: Literal["llm", "rules"]
    logged_meals: list[MealLogResponse] = Field(default_factory=list)


class WaterLogCreate(BaseModel):
    amount_ml: Annotated[float, Field(gt=0, le=5000)] = 250.0
    log_date: Optional[date] = None


class WaterLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount_ml: float
    log_date: date
    logged_at: Optional[datetime] = None


class WaterSummaryResponse(BaseModel):
    log_date: date
    total_ml: float
    target_ml: float
    progress_pct: float
    logs: list[WaterLogResponse]


class BatchMealLogCreate(BaseModel):
    meals: Annotated[list[MealLogCreate], Field(min_length=1, max_length=50)]


class QuickLogAIRequest(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=1000)]
    log_date: Optional[date] = None
    meal_type: Optional[MealType] = None


class QuickLogItemResponse(BaseModel):
    name: str
    quantity: float = 1.0
    meal_type: MealType = "Breakfast"
    calories: float
    protein: float
    carbs: float
    fat: float
    fiber: float
    confidence: float = 1.0


class QuickLogAIResponse(BaseModel):
    parsed_items: list[QuickLogItemResponse]
    summary_note: Optional[str] = None
    source: Literal["llm", "heuristic"]


class SubstitutionItemResponse(BaseModel):
    food: FoodResponse
    original_food_name: str
    serving_multiplier: float
    adjusted_serving_size: str
    adjusted_calories: float
    adjusted_protein: float
    adjusted_carbs: float
    adjusted_fat: float
    adjusted_fiber: float
    match_score: float
    reason: str


class SubstitutionResponse(BaseModel):
    original_food_id: int
    original_food_name: str
    substitutions: list[SubstitutionItemResponse]


class MealPlanSlotItem(BaseModel):
    food: FoodResponse
    servings: float
    adjusted_serving: str
    calories: float
    protein: float
    carbs: float
    fat: float
    fiber: float


class MealPlanSlot(BaseModel):
    meal_type: MealType
    target_calories: float
    total_calories: float
    total_protein: float
    total_carbs: float
    total_fat: float
    total_fiber: float
    items: list[MealPlanSlotItem]


class MealPlanResponse(BaseModel):
    target_calories: float
    total_calories: float
    total_protein: float
    total_carbs: float
    total_fat: float
    total_fiber: float
    adherence_pct: float
    slots: list[MealPlanSlot]
    ai_tips: Optional[str] = None


class AnalyticsSummaryResponse(BaseModel):
    period_days: int
    streak_days: int
    avg_calories: float
    avg_protein_g: float
    avg_carbs_g: float
    avg_fat_g: float
    avg_fiber_g: float
    adherence_score_pct: float
    days_logged: int
    total_meals_logged: int
    total_water_ml: float


class WeightLogCreate(BaseModel):
    weight_kg: Annotated[float, Field(ge=20.0, le=400.0)]
    log_date: Optional[date] = None
    note: Optional[Annotated[str, Field(max_length=255)]] = None


class WeightLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    weight_kg: float
    log_date: date
    note: Optional[str] = None
    logged_at: Optional[datetime] = None


class WeightHistoryResponse(BaseModel):
    period_days: int
    current_weight_kg: Optional[float] = None
    start_weight_kg: Optional[float] = None
    change_kg: float
    entries: list[WeightLogResponse]


# ---------------------------------------------------------------------------
# Live activity tracking (wearables)
# ---------------------------------------------------------------------------

ActivityState = Literal["sleep", "rest", "light", "walk", "workout"]


class DevicePresetResponse(BaseModel):
    """A mock device the user can pair with, offered by the connect screen."""

    key: str
    vendor: str
    model_name: str
    description: str


class DeviceConnectRequest(BaseModel):
    preset_key: Annotated[str, Field(min_length=1, max_length=64)]
    # Days of history to backfill so trends are not empty on first connect.
    backfill_days: Annotated[int, Field(ge=0, le=30)] = 7


class WearableDeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    preset_key: str
    vendor: str
    model_name: str
    is_mock: bool
    is_active: bool
    battery_pct: int
    last_synced_at: Optional[datetime] = None
    connected_at: Optional[datetime] = None


class ActivitySampleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    minute_of_day: int
    recorded_at: datetime
    activity_state: str
    heart_rate_bpm: int
    steps: int
    calories_burned: float
    distance_km: float
    spo2_pct: float


class WorkoutSessionResponse(BaseModel):
    name: str
    started_at: datetime
    ended_at: datetime
    duration_minutes: int
    calories_burned: float
    avg_heart_rate: int
    peak_heart_rate: int
    distance_km: float
    steps: int


class HeartRateZoneBand(BaseModel):
    """One named heart-rate zone: its bounds, and the time spent in it.

    Garmin and Whoop both present time-in-zone as its own summary rather than
    as a wash behind the day's trace, which keeps the trace readable. Carrying
    the minutes on the band means the two can never be computed from different
    thresholds.
    """

    name: str
    min_bpm: int
    max_bpm: int
    minutes: int = 0


class ActivityGoals(BaseModel):
    steps: int
    active_calories: float
    exercise_minutes: int
    sleep_hours: float


class ActivitySummaryResponse(BaseModel):
    log_date: date
    device: Optional[WearableDeviceResponse] = None
    steps: int
    distance_km: float
    total_calories_burned: float
    active_calories_burned: float
    active_minutes: int
    exercise_minutes: int
    stand_hours: int
    avg_heart_rate: int
    resting_heart_rate: int
    max_heart_rate: int
    avg_spo2_pct: float
    sleep_hours: float
    sleep_quality_pct: float
    sample_count: int
    last_sample_at: Optional[datetime] = None
    goals: ActivityGoals
    hourly_steps: list[int]
    hourly_heart_rate: list[int]
    hourly_distance_km: list[float]
    hourly_hr_min: list[int]
    hourly_hr_max: list[int]
    hourly_active_calories: list[float]
    hourly_state: list[str]
    #: The wearer's age-estimated maximum, which anchors the zone bands.
    max_heart_rate_estimated: int
    hr_zones: list[HeartRateZoneBand]
    workouts: list[WorkoutSessionResponse]


class LiveActivityResponse(BaseModel):
    """The ticking readout: the current minute, plus the day so far."""

    connected: bool
    device: Optional[WearableDeviceResponse] = None
    is_live: bool = False
    server_time: datetime
    log_date: date
    heart_rate_bpm: int = 0
    activity_state: str = "rest"
    activity_label: str = "No device"
    steps_today: int = 0
    active_calories_today: float = 0.0
    distance_km_today: float = 0.0
    exercise_minutes_today: int = 0
    spo2_pct: float = 0.0
    heart_rate_zone: str = "—"
    goals: Optional[ActivityGoals] = None
    # Most recent minutes of heart rate, oldest first, for the live trace.
    recent_heart_rates: list[int] = Field(default_factory=list)


class ActivityHistoryPoint(BaseModel):
    date: date
    steps: int
    active_calories_burned: float
    exercise_minutes: int
    sleep_hours: float
    resting_heart_rate: int
    avg_heart_rate: int
    distance_km: float


class ActivityHistoryResponse(BaseModel):
    period_days: int
    avg_steps: int
    avg_active_calories: float
    avg_sleep_hours: float
    total_exercise_minutes: int
    days: list[ActivityHistoryPoint]


class ActivityNutritionInsightResponse(BaseModel):
    """How the day's movement changes what the user should eat."""

    log_date: date
    has_device: bool
    base_target_calories: float
    active_calories_burned: float
    credited_calories: float
    adjusted_target_calories: float
    consumed_calories: float
    remaining_calories: float
    extra_protein_g: float
    extra_water_ml: float
    readiness_score: float
    readiness_label: str
    headline: str
    tips: list[str]


class ActivitySyncResponse(BaseModel):
    device: WearableDeviceResponse
    synced_days: int
    samples_written: int
    summary: ActivitySummaryResponse
