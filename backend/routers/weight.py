"""Weight progress check-in and trend history endpoints.

Every query is scoped to the authenticated user. Logging a weight entry for a
calendar day upserts that day's check-in and keeps the user's profile weight
and derived targets in sync when a profile exists.
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from backend.database import Profile, User, WeightLog, get_db
from backend.nutrition import calculate_targets
from backend.schemas import WeightHistoryResponse, WeightLogCreate, WeightLogResponse
from backend.security import get_current_user

router = APIRouter(prefix="/weight", tags=["weight"])


def _sync_profile_weight(db: Session, user_id: int, weight_kg: float) -> None:
    """Keep profile.weight and derived BMI/BMR/macro targets aligned with the latest check-in."""
    profile = db.query(Profile).filter(Profile.user_id == user_id).first()
    if profile is None or profile.height <= 0:
        return

    profile.weight = weight_kg
    targets = calculate_targets(
        weight_kg=weight_kg,
        height_cm=profile.height,
        age=profile.age,
        gender=profile.gender,
        activity_level=profile.activity_level,
        fitness_goal=profile.fitness_goal,
    )
    profile.bmi = targets.bmi
    profile.bmr = targets.bmr
    profile.target_calories = targets.target_calories
    profile.target_protein = targets.target_protein
    profile.target_carbs = targets.target_carbs
    profile.target_fat = targets.target_fat


@router.get("/history", response_model=WeightHistoryResponse)
def get_weight_history(
    days: int = Query(30, ge=7, le=365, description="Lookback window in days"),
    end_date: date | None = Query(None, description="Inclusive end date; defaults to today"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    end = end_date or date.today()
    start = end - timedelta(days=days - 1)

    entries = (
        db.query(WeightLog)
        .filter(
            WeightLog.user_id == current_user.id,
            WeightLog.log_date >= start,
            WeightLog.log_date <= end,
        )
        .order_by(WeightLog.log_date.asc(), WeightLog.id.asc())
        .all()
    )

    if entries:
        start_weight = round(float(entries[0].weight_kg), 1)
        current_weight = round(float(entries[-1].weight_kg), 1)
        change_kg = round(current_weight - start_weight, 1)
    else:
        profile_weight = (
            round(float(current_user.profile.weight), 1)
            if current_user.profile and current_user.profile.weight > 0
            else None
        )
        start_weight = profile_weight
        current_weight = profile_weight
        change_kg = 0.0

    return WeightHistoryResponse(
        period_days=days,
        current_weight_kg=current_weight,
        start_weight_kg=start_weight,
        change_kg=change_kg,
        entries=[WeightLogResponse.model_validate(entry) for entry in entries],
    )


@router.post("", response_model=WeightLogResponse, status_code=status.HTTP_201_CREATED)
def log_weight(
    payload: WeightLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    day = payload.log_date or date.today()
    note = payload.note.strip() if payload.note else None

    entry = (
        db.query(WeightLog)
        .filter(WeightLog.user_id == current_user.id, WeightLog.log_date == day)
        .first()
    )
    if entry is None:
        entry = WeightLog(
            user_id=current_user.id,
            weight_kg=round(payload.weight_kg, 1),
            log_date=day,
            note=note or None,
        )
        db.add(entry)
    else:
        entry.weight_kg = round(payload.weight_kg, 1)
        entry.note = note or None

    latest_entry = (
        db.query(WeightLog)
        .filter(WeightLog.user_id == current_user.id)
        .order_by(WeightLog.log_date.desc(), WeightLog.id.desc())
        .first()
    )
    if latest_entry is None or day >= latest_entry.log_date:
        _sync_profile_weight(db, current_user.id, round(payload.weight_kg, 1))

    db.commit()
    db.refresh(entry)
    return WeightLogResponse.model_validate(entry)


@router.delete("/{weight_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_weight_log(
    weight_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = db.query(WeightLog).filter(WeightLog.id == weight_id).first()
    if entry is None or entry.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Weight log entry not found")

    db.delete(entry)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
