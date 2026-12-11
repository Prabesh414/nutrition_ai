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
    targets: NutrientTotals
    remaining: NutrientTotals
    meals: list[MealLogResponse]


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

