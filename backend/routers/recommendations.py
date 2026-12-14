"""Personalised recommendations for the authenticated user."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend import activity_service
from backend.database import FoodItem, MealLog, User, get_db
from backend.ml.lstm_model import predict_next_nutrient_target
from backend.nutrition import DEFAULT_FIBER_TARGET_G
from backend.recommendation import (
    generate_daily_meal_plan,
    get_substitutions,
    recommend_food,
)
from backend.schemas import (
    DailyTargets,
    MealPlanResponse,
    PersonalizedRecommendationsResponse,
    RecommendationResponse,
    SubstitutionResponse,
)
from backend.security import get_current_user

router = APIRouter(prefix="/recommendations", tags=["recommendations"])

FALLBACK_TARGETS = {
    "calories": 2000.0,
    "protein": 100.0,
    "carbs": 250.0,
    "fat": 65.0,
    "fiber": DEFAULT_FIBER_TARGET_G,
}


@router.get("", response_model=PersonalizedRecommendationsResponse)
def get_recommendations(
    log_date: date | None = Query(None, description="Calendar day; defaults to today"),
    cuisine: str | None = Query(None, description="Cuisine region filter e.g. South Asian, East Asian, Western, Global"),
    limit: int = Query(12, ge=1, le=50),
    use_activity: bool = Query(
        True,
        description="Credit calories burned on the connected watch towards today's target",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    day = log_date or date.today()
    profile = current_user.profile

    daily_targets = dict(FALLBACK_TARGETS)
    dietary_preference = "None"
    if profile:
        daily_targets = {
            "calories": profile.target_calories or FALLBACK_TARGETS["calories"],
            "protein": profile.target_protein or FALLBACK_TARGETS["protein"],
            "carbs": profile.target_carbs or FALLBACK_TARGETS["carbs"],
            "fat": profile.target_fat or FALLBACK_TARGETS["fat"],
            "fiber": DEFAULT_FIBER_TARGET_G,
        }
        dietary_preference = profile.dietary_preference or "None"

    # A connected watch raises the day's energy budget, so what is left to
    # eat -- and therefore what gets recommended -- reflects the training the
    # user actually did. Only part of the burn is credited; see
    # `wearables.ACTIVITY_CREDIT_FACTOR` for why eating all of it back is the
    # standard way a tracked deficit disappears.
    if use_activity:
        credit = activity_service.activity_calorie_credit(db, current_user.id, day)
        if credit > 0:
            daily_targets["calories"] += credit
            # Protein carries the recovery load, so it scales with the credit
            # at 4 kcal/g; carbohydrate and fat targets are left alone.
            daily_targets["protein"] += round(credit * 0.25 / 4.0, 1)

    # Only today's meals feed the sequence model; the previous version replayed
    # the user's entire history, so a month-old breakfast still shaped advice.
    todays_meals = (
        db.query(MealLog)
        .filter(MealLog.user_id == current_user.id, MealLog.log_date == day)
        .order_by(MealLog.logged_at.asc(), MealLog.id.asc())
        .all()
    )

    consumed = {
        "calories": sum(m.calories for m in todays_meals),
        "protein": sum(m.protein for m in todays_meals),
        "carbs": sum(m.carbs for m in todays_meals),
        "fat": sum(m.fat for m in todays_meals),
        "fiber": sum(m.fiber for m in todays_meals),
    }

    history = [
        {"calories": m.calories, "protein": m.protein, "carbs": m.carbs, "fat": m.fat, "fiber": m.fiber}
        for m in todays_meals
    ]

    remaining = {key: max(0.0, daily_targets[key] - consumed[key]) for key in daily_targets}

    next_meal = predict_next_nutrient_target(history, daily_targets, remaining_targets=remaining)

    recommendations = recommend_food(
        db,
        target_calories=next_meal["calories"],
        target_protein=next_meal["protein"],
        target_carbs=next_meal["carbs"],
        target_fat=next_meal["fat"],
        target_fiber=next_meal["fiber"],
        dietary_preference=dietary_preference,
        cuisine=cuisine,
        k=limit,
    )

    def as_targets(values: dict) -> DailyTargets:
        return DailyTargets(
            calories=round(values["calories"], 1),
            protein_g=round(values["protein"], 1),
            carbs_g=round(values["carbs"], 1),
            fat_g=round(values["fat"], 1),
            fiber_g=round(values["fiber"], 1),
        )

    return PersonalizedRecommendationsResponse(
        daily_targets=as_targets(daily_targets),
        consumed_today=as_targets(consumed),
        next_meal_targets=as_targets(next_meal),
        recommendations=[RecommendationResponse(**item) for item in recommendations],
    )


@router.get("/substitutions", response_model=SubstitutionResponse)
def get_food_substitutions(
    food_id: int = Query(..., description="ID of the food to find alternatives for"),
    limit: int = Query(5, ge=1, le=20),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Find healthy alternative foods with equivalent energy/macros."""
    original = db.query(FoodItem).filter(FoodItem.id == food_id).first()
    if original is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Food item not found")

    dietary_preference = current_user.profile.dietary_preference if current_user.profile else "None"
    subs = get_substitutions(
        db,
        food_id=food_id,
        dietary_preference=dietary_preference or "None",
        k=limit,
        original=original,
    )

    return SubstitutionResponse(
        original_food_id=original.id,
        original_food_name=str(original.name).title(),
        substitutions=subs,
    )


@router.get("/daily-plan", response_model=MealPlanResponse)
@router.post("/daily-plan", response_model=MealPlanResponse)
def get_daily_meal_plan(
    cuisine: str | None = Query(None, description="Optional cuisine preference e.g. South Asian, East Asian, Western"),
    use_activity: bool = Query(
        True, description="Size the plan against calories burned on the connected watch"
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate a cohesive 4-meal daily nutrition plan calibrated to user goals."""
    profile = current_user.profile
    targets = dict(FALLBACK_TARGETS)
    dietary_preference = "None"
    if profile:
        targets = {
            "calories": profile.target_calories or FALLBACK_TARGETS["calories"],
            "protein": profile.target_protein or FALLBACK_TARGETS["protein"],
            "carbs": profile.target_carbs or FALLBACK_TARGETS["carbs"],
            "fat": profile.target_fat or FALLBACK_TARGETS["fat"],
            "fiber": DEFAULT_FIBER_TARGET_G,
        }
        dietary_preference = profile.dietary_preference or "None"

    if use_activity:
        credit = activity_service.activity_calorie_credit(db, current_user.id, date.today())
        if credit > 0:
            targets["calories"] += credit
            targets["protein"] += round(credit * 0.25 / 4.0, 1)

    plan = generate_daily_meal_plan(
        db,
        target_calories=targets["calories"],
        target_protein=targets["protein"],
        target_carbs=targets["carbs"],
        target_fat=targets["fat"],
        target_fiber=targets["fiber"],
        dietary_preference=dietary_preference,
        cuisine=cuisine,
    )
    return plan

