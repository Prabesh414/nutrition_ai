"""Nutrition coach chat endpoint, including natural-language meal logging."""
from datetime import date, datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend import activity_service
from backend.chat import generate_reply
from backend.database import MealLog, User, get_db
from backend.quick_log_parser import extract_logged_meal_intent, parse_quick_log
from backend.schemas import ChatRequest, ChatResponse, MealLogResponse, MealType, ProfileResponse
from backend.security import get_current_user

router = APIRouter(prefix="/chat", tags=["chat"])


def _default_meal_slot() -> MealType:
    hour = datetime.now().hour
    if hour < 11:
        return "Breakfast"
    if hour < 15:
        return "Lunch"
    if hour < 18:
        return "Snack"
    return "Dinner"


@router.post("", response_model=ChatResponse)
def chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Answer a nutrition question or log shared foods into the user's dashboard."""
    target_day = payload.log_date or date.today()
    food_phrase, explicit_slot = extract_logged_meal_intent(payload.message)

    if food_phrase:
        meal_slot = explicit_slot or _default_meal_slot()
        parsed = parse_quick_log(
            db,
            food_phrase,
            default_meal_type=meal_slot,
            user_id=current_user.id,
        )
        if parsed.parsed_items:
            created: list[MealLog] = []
            for item in parsed.parsed_items:
                meal = MealLog(
                    user_id=current_user.id,
                    name=item.name,
                    quantity=item.quantity,
                    meal_type=item.meal_type,
                    calories=item.calories,
                    protein=item.protein,
                    carbs=item.carbs,
                    fat=item.fat,
                    fiber=item.fiber,
                    log_date=target_day,
                )
                db.add(meal)
                created.append(meal)
            db.commit()
            for meal in created:
                db.refresh(meal)

            total_cal = round(sum(m.calories for m in created))
            lines = [
                f"Logged **{len(created)}** item{'s' if len(created) != 1 else ''} to your **{target_day}** dashboard (**{total_cal} kcal**):"
            ]
            for m in created:
                lines.append(
                    f"- **{m.name}** ({m.quantity}x, {m.meal_type}) — {round(m.calories)} kcal "
                    f"(P: {m.protein}g, C: {m.carbs}g, F: {m.fat}g)"
                )

            return ChatResponse(
                reply="\n".join(lines),
                source="llm" if parsed.source == "llm" else "rules",
                logged_meals=[MealLogResponse.model_validate(m) for m in created],
            )

    profile = None
    if current_user.profile is not None:
        profile = ProfileResponse.model_validate(current_user.profile).model_dump()

    meals = (
        db.query(MealLog)
        .filter(MealLog.user_id == current_user.id, MealLog.log_date == target_day)
        .all()
    )
    consumed = {
        "calories": sum(m.calories for m in meals),
        "protein": sum(m.protein for m in meals),
        "carbs": sum(m.carbs for m in meals),
        "fat": sum(m.fat for m in meals),
        "fiber": sum(m.fiber for m in meals),
    }

    # The coach sees the connected watch too, so "should I eat more today?"
    # is answered against what the user did, not only what they weigh.
    activity = activity_service.coach_context_line(db, current_user.id, target_day)

    reply, source = generate_reply(
        payload.message,
        display_name=current_user.display_name,
        profile=profile,
        consumed=consumed,
        activity=activity,
    )
    return ChatResponse(reply=reply, source=source)
