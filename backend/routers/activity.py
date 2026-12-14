"""Live activity tracking from a connected smart watch.

Every endpoint is scoped to the authenticated user and, where it reports on a
day, to that calendar day. No vendor SDK is integrated yet: devices paired
here are simulated by `backend.wearables`, and every response says so through
`is_mock` so the UI can label it rather than pass it off as measured.
"""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend import activity_service as service
from backend import wearables
from backend.database import ActivitySample, MealLog, User, WearableDevice, get_db
from backend.schemas import (
    ActivityGoals,
    HeartRateZoneBand,
    ActivityHistoryPoint,
    ActivityHistoryResponse,
    ActivityNutritionInsightResponse,
    ActivitySampleResponse,
    ActivitySummaryResponse,
    ActivitySyncResponse,
    DeviceConnectRequest,
    DevicePresetResponse,
    LiveActivityResponse,
    WearableDeviceResponse,
    WorkoutSessionResponse,
)
from backend.security import get_current_user
from backend.wearables import PRESETS_BY_KEY, STATE_LABELS, ActivitySummary

router = APIRouter(prefix="/activity", tags=["activity"])

FALLBACK_TARGET_CALORIES = 2000.0


def _require_device(db: Session, user_id: int) -> WearableDevice:
    device = service.active_device(db, user_id)
    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No smart watch is connected. Pair a device first.",
        )
    return device


def _summary_response(
    summary: ActivitySummary,
    device: WearableDevice | None,
    wearer: wearables.WearerProfile | None = None,
    samples: list | None = None,
) -> ActivitySummaryResponse:
    wearer = wearer or wearables.WearerProfile()
    minutes = service.zone_minutes(samples, wearer) if samples else {}
    return ActivitySummaryResponse(
        log_date=summary.log_date,
        device=WearableDeviceResponse.model_validate(device) if device else None,
        steps=summary.steps,
        distance_km=summary.distance_km,
        total_calories_burned=summary.total_calories_burned,
        active_calories_burned=summary.active_calories_burned,
        active_minutes=summary.active_minutes,
        exercise_minutes=summary.exercise_minutes,
        stand_hours=summary.stand_hours,
        avg_heart_rate=summary.avg_heart_rate,
        resting_heart_rate=summary.resting_heart_rate,
        max_heart_rate=summary.max_heart_rate,
        avg_spo2_pct=summary.avg_spo2_pct,
        sleep_hours=summary.sleep_hours,
        sleep_quality_pct=summary.sleep_quality_pct,
        sample_count=summary.sample_count,
        last_sample_at=summary.last_sample_at,
        goals=ActivityGoals(**service.goals()),
        hourly_steps=summary.hourly_steps,
        hourly_heart_rate=summary.hourly_heart_rate,
        hourly_distance_km=summary.hourly_distance_km,
        hourly_hr_min=summary.hourly_hr_min,
        hourly_hr_max=summary.hourly_hr_max,
        hourly_active_calories=summary.hourly_active_calories,
        hourly_state=summary.hourly_state,
        max_heart_rate_estimated=wearer.max_hr,
        hr_zones=[
            HeartRateZoneBand(
                name=name, min_bpm=low, max_bpm=high, minutes=minutes.get(name, 0)
            )
            for name, low, high in service.heart_rate_zone_bands(wearer)
        ],
        workouts=[WorkoutSessionResponse(**vars(session)) for session in summary.workouts],
    )


# --------------------------------------------------------------------------
# Devices
# --------------------------------------------------------------------------

@router.get("/devices/available", response_model=list[DevicePresetResponse])
def list_available_devices():
    """The mock watches a user can pair with."""
    return [
        DevicePresetResponse(
            key=preset.key,
            vendor=preset.vendor,
            model_name=preset.model_name,
            description=preset.description,
        )
        for preset in wearables.DEVICE_PRESETS
    ]


@router.get("/devices", response_model=list[WearableDeviceResponse])
def list_connected_devices(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return [
        WearableDeviceResponse.model_validate(device)
        for device in service.list_devices(db, current_user.id)
    ]


@router.post("/devices", response_model=ActivitySyncResponse, status_code=status.HTTP_201_CREATED)
def connect_device(
    payload: DeviceConnectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Pair a simulated watch and backfill recent history.

    The backfill is what makes the trend views meaningful on the first visit;
    without it a newly paired device shows a single partial day.
    """
    if payload.preset_key not in PRESETS_BY_KEY:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unknown device '{payload.preset_key}'",
        )

    device = service.connect_device(db, current_user.id, payload.preset_key)
    synced_days, written = service.sync_range(db, device=device, days=max(1, payload.backfill_days))

    profile = service.wearer_profile(db, current_user.id)
    today = date.today()
    return ActivitySyncResponse(
        device=WearableDeviceResponse.model_validate(device),
        synced_days=synced_days,
        samples_written=written,
        summary=_summary_response(
            service.day_summary(db, current_user.id, today, profile),
            device,
            profile,
            service.samples_for_day(db, current_user.id, today),
        ),
    )


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def disconnect_device(
    device_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    device = db.query(WearableDevice).filter(WearableDevice.id == device_id).first()
    # Another user's device returns 404, not 403, so ids cannot be probed.
    if device is None or device.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    service.disconnect_device(db, device)
    return None


# --------------------------------------------------------------------------
# Sync and reads
# --------------------------------------------------------------------------

@router.post("/sync", response_model=ActivitySyncResponse)
def sync_activity(
    days: int = Query(1, ge=1, le=30, description="Days to re-sync, ending today"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Pull the latest telemetry from the paired watch."""
    device = _require_device(db, current_user.id)
    synced_days, written = service.sync_range(db, device=device, days=days)

    profile = service.wearer_profile(db, current_user.id)
    today = date.today()
    return ActivitySyncResponse(
        device=WearableDeviceResponse.model_validate(device),
        synced_days=synced_days,
        samples_written=written,
        summary=_summary_response(
            service.day_summary(db, current_user.id, today, profile),
            device,
            profile,
            service.samples_for_day(db, current_user.id, today),
        ),
    )


@router.get("/live", response_model=LiveActivityResponse)
def get_live_activity(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """The current readout, for a view that polls every few seconds.

    Returns `connected: false` rather than a 404 when no watch is paired, so
    the dashboard card can render a pairing prompt without treating a normal
    state as an error.
    """
    now = datetime.now()
    today = now.date()
    device = service.active_device(db, current_user.id)
    if device is None:
        return LiveActivityResponse(connected=False, server_time=now, log_date=today)

    service.ensure_synced(db, device=device, day=today, now=now)
    profile = service.wearer_profile(db, current_user.id)
    samples = service.samples_for_day(db, current_user.id, today)
    summary = wearables.summarise(samples, log_date=today, profile=profile)

    if not samples:
        return LiveActivityResponse(
            connected=True,
            device=WearableDeviceResponse.model_validate(device),
            server_time=now,
            log_date=today,
            goals=ActivityGoals(**service.goals()),
        )

    latest = samples[-1]
    heart_rate = wearables.instantaneous_reading(
        user_id=current_user.id,
        device_id=device.id,
        day=today,
        minute_of_day=latest.minute_of_day,
        second=now.second,
        base_heart_rate=latest.heart_rate_bpm,
    )
    resting = summary.resting_heart_rate or wearables.resting_hr_reference(profile)

    return LiveActivityResponse(
        connected=True,
        device=WearableDeviceResponse.model_validate(device),
        # The stream is live only while the latest sample is the current
        # minute; a stale device should not pretend to be streaming.
        is_live=latest.minute_of_day >= (now.hour * 60 + now.minute) - 2,
        server_time=now,
        log_date=today,
        heart_rate_bpm=heart_rate,
        activity_state=latest.activity_state,
        activity_label=STATE_LABELS.get(latest.activity_state, "Active"),
        steps_today=summary.steps,
        active_calories_today=summary.active_calories_burned,
        distance_km_today=summary.distance_km,
        exercise_minutes_today=summary.exercise_minutes,
        spo2_pct=latest.spo2_pct,
        heart_rate_zone=service.heart_rate_zone(heart_rate, profile, resting),
        goals=ActivityGoals(**service.goals()),
        recent_heart_rates=[s.heart_rate_bpm for s in samples[-60:]],
    )


@router.get("/summary", response_model=ActivitySummaryResponse)
def get_activity_summary(
    log_date: date | None = Query(None, description="Calendar day; defaults to today"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """A full day of activity: rings, hourly curves, sleep and sessions."""
    day = log_date or date.today()
    device = service.active_device(db, current_user.id)
    if device is not None and day == date.today():
        service.ensure_synced(db, device=device, day=day)

    profile = service.wearer_profile(db, current_user.id)
    return _summary_response(
        service.day_summary(db, current_user.id, day, profile),
        device,
        profile,
        service.samples_for_day(db, current_user.id, day),
    )


@router.get("/samples", response_model=list[ActivitySampleResponse])
def get_activity_samples(
    log_date: date | None = Query(None, description="Calendar day; defaults to today"),
    resolution_minutes: int = Query(5, ge=1, le=60, description="Downsample interval"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Raw telemetry for one day, downsampled for charting.

    A day is 1,440 rows; sending them all to draw a 600-pixel trace wastes
    both the wire and the browser, so only every nth minute is returned.
    """
    day = log_date or date.today()
    samples = service.samples_for_day(db, current_user.id, day)
    return [
        ActivitySampleResponse.model_validate(sample)
        for sample in samples
        if sample.minute_of_day % resolution_minutes == 0
    ]


@router.get("/history", response_model=ActivityHistoryResponse)
def get_activity_history(
    days: int = Query(7, ge=2, le=90, description="Lookback window in days"),
    end_date: date | None = Query(None, description="Inclusive end date; defaults to today"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Day-by-day activity trends over a window."""
    end = end_date or date.today()
    start = end - timedelta(days=days - 1)
    profile = service.wearer_profile(db, current_user.id)

    rows = (
        db.query(ActivitySample)
        .filter(
            ActivitySample.user_id == current_user.id,
            ActivitySample.log_date >= start,
            ActivitySample.log_date <= end,
        )
        .order_by(ActivitySample.minute_of_day.asc())
        .all()
    )

    by_day: dict[date, list] = {}
    for row in rows:
        by_day.setdefault(row.log_date, []).append(row)

    points: list[ActivityHistoryPoint] = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        summary = wearables.summarise(by_day.get(day, []), log_date=day, profile=profile)
        points.append(
            ActivityHistoryPoint(
                date=day,
                steps=summary.steps,
                active_calories_burned=summary.active_calories_burned,
                exercise_minutes=summary.exercise_minutes,
                sleep_hours=summary.sleep_hours,
                resting_heart_rate=summary.resting_heart_rate,
                avg_heart_rate=summary.avg_heart_rate,
                distance_km=summary.distance_km,
            )
        )

    # Averages are taken over days that actually have telemetry; dividing by
    # the whole window would quietly halve every figure after a fresh pairing.
    logged = [point for point in points if point.steps or point.active_calories_burned]
    divisor = max(1, len(logged))
    return ActivityHistoryResponse(
        period_days=days,
        avg_steps=int(round(sum(p.steps for p in logged) / divisor)),
        avg_active_calories=round(sum(p.active_calories_burned for p in logged) / divisor, 1),
        avg_sleep_hours=round(sum(p.sleep_hours for p in logged) / divisor, 2),
        total_exercise_minutes=sum(p.exercise_minutes for p in points),
        days=points,
    )


@router.get("/insights", response_model=ActivityNutritionInsightResponse)
def get_activity_insights(
    log_date: date | None = Query(None, description="Calendar day; defaults to today"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """What the day's movement means for the day's eating.

    This is where the tracker earns its place: an energy figure alone is
    trivia until it moves the intake target, the protein ask and the fluid
    ask that the rest of the app already plans against.
    """
    day = log_date or date.today()
    device = service.active_device(db, current_user.id)
    profile_row = current_user.profile
    base_target = (
        profile_row.target_calories
        if profile_row and profile_row.target_calories
        else FALLBACK_TARGET_CALORIES
    )
    fitness_goal = profile_row.fitness_goal if profile_row else "Maintain Weight"

    consumed = sum(
        meal.calories
        for meal in db.query(MealLog).filter(
            MealLog.user_id == current_user.id, MealLog.log_date == day
        )
    )

    if device is None:
        return ActivityNutritionInsightResponse(
            log_date=day,
            has_device=False,
            base_target_calories=round(base_target, 0),
            active_calories_burned=0.0,
            credited_calories=0.0,
            adjusted_target_calories=round(base_target, 0),
            consumed_calories=round(consumed, 1),
            remaining_calories=round(base_target - consumed, 1),
            extra_protein_g=0.0,
            extra_water_ml=0.0,
            readiness_score=0.0,
            readiness_label="No device",
            headline=(
                "No watch is connected, so today's target is based on your profile alone. "
                "Pair a device to have the plan follow what you actually did."
            ),
            tips=["Connect a smart watch to adjust your targets from measured activity."],
        )

    if day == date.today():
        service.ensure_synced(db, device=device, day=day)

    wearer = service.wearer_profile(db, current_user.id)
    summary = service.day_summary(db, current_user.id, day, wearer)
    insight = wearables.nutrition_insight(
        summary,
        base_target_calories=base_target,
        fitness_goal=fitness_goal,
        profile=wearer,
    )

    return ActivityNutritionInsightResponse(
        log_date=day,
        has_device=True,
        base_target_calories=insight.base_target_calories,
        active_calories_burned=insight.active_calories_burned,
        credited_calories=insight.credited_calories,
        adjusted_target_calories=insight.adjusted_target_calories,
        consumed_calories=round(consumed, 1),
        remaining_calories=round(insight.adjusted_target_calories - consumed, 1),
        extra_protein_g=insight.extra_protein_g,
        extra_water_ml=insight.extra_water_ml,
        readiness_score=insight.readiness_score,
        readiness_label=insight.readiness_label,
        headline=insight.headline,
        tips=insight.tips,
    )
