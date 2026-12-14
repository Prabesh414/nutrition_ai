"""Persistence and orchestration for wearable activity data.

Sits between the HTTP layer and `backend.wearables`, which holds the
simulation and the formulae and knows nothing about the database. This module
owns the opposite half: reading and writing `wearable_devices` and
`activity_samples`, and deciding how much of a day should exist yet.

Replacing the mock with a real vendor integration means changing
`sync_day`'s one call to `wearables.generate_day_samples` into a fetch. The
upsert, the roll-up and everything downstream stay as they are.
"""
from __future__ import annotations

import logging
import random
from collections.abc import Sequence
from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from backend import wearables
from backend.database import ActivitySample, Profile, WearableDevice
from backend.wearables import (
    BACKFILL_DAYS,
    DEFAULT_ACTIVE_CALORIE_GOAL,
    DEFAULT_EXERCISE_MINUTE_GOAL,
    DEFAULT_SLEEP_GOAL_HOURS,
    DEFAULT_STEP_GOAL,
    PRESETS_BY_KEY,
    ActivitySummary,
    WearerProfile,
)

logger = logging.getLogger(__name__)


# --------------------------------------------------------------------------
# Devices
# --------------------------------------------------------------------------

def active_device(db: Session, user_id: int) -> WearableDevice | None:
    """The user's currently paired device, if any."""
    return (
        db.query(WearableDevice)
        .filter(WearableDevice.user_id == user_id, WearableDevice.is_active.is_(True))
        .order_by(WearableDevice.id.desc())
        .first()
    )


def list_devices(db: Session, user_id: int) -> list[WearableDevice]:
    return (
        db.query(WearableDevice)
        .filter(WearableDevice.user_id == user_id)
        .order_by(WearableDevice.is_active.desc(), WearableDevice.id.desc())
        .all()
    )


def connect_device(db: Session, user_id: int, preset_key: str) -> WearableDevice:
    """Pair a mock device, deactivating any other.

    One active device at a time: two watches streaming into the same day
    would double-count every step, and nothing in this app reconciles them.
    """
    preset = PRESETS_BY_KEY[preset_key]

    for existing in db.query(WearableDevice).filter(WearableDevice.user_id == user_id).all():
        existing.is_active = False

    device = WearableDevice(
        user_id=user_id,
        preset_key=preset.key,
        vendor=preset.vendor,
        model_name=preset.model_name,
        is_mock=True,
        is_active=True,
        battery_pct=_battery_for(preset.key, date.today()),
    )
    db.add(device)
    db.commit()
    db.refresh(device)
    return device


def disconnect_device(db: Session, device: WearableDevice) -> None:
    """Unpair a device and drop the samples it produced.

    The samples are simulated and reproducible from the device id, so keeping
    orphaned telemetry after an unpair would only leave the dashboard showing
    a day no connected device accounts for.
    """
    db.query(ActivitySample).filter(ActivitySample.device_id == device.id).delete()
    db.delete(device)
    db.commit()


def _battery_for(preset_key: str, day: date) -> int:
    """A plausible battery level that drains over the day and does not jump."""
    rng = random.Random(hash(preset_key) ^ day.toordinal())
    start = rng.randint(72, 99)
    drained = int(datetime.now().hour * rng.uniform(1.2, 2.4))
    return max(8, start - drained)


# --------------------------------------------------------------------------
# Sync
# --------------------------------------------------------------------------

def wearer_profile(db: Session, user_id: int) -> WearerProfile:
    profile = db.query(Profile).filter(Profile.user_id == user_id).first()
    return WearerProfile.from_profile(profile)


def _elapsed_minute(day: date, now: datetime | None = None) -> int | None:
    """How far into `day` the clock has reached; `None` means the whole day.

    Today is truncated at the current minute, which is what makes the live
    view a stream rather than a day already written. A future day yields -1,
    so nothing is generated for it at all.
    """
    now = now or datetime.now()
    today = now.date()
    if day > today:
        return -1
    if day < today:
        return None
    return now.hour * 60 + now.minute


def sync_day(
    db: Session,
    *,
    device: WearableDevice,
    day: date,
    profile: WearerProfile,
    now: datetime | None = None,
) -> int:
    """Bring one day's stored samples up to date. Returns rows written.

    Idempotent: a minute already stored is left alone, because the generator
    is deterministic per minute and re-writing it would only churn the table.
    """
    until = _elapsed_minute(day, now)
    if until == -1:
        return 0

    preset = PRESETS_BY_KEY.get(device.preset_key, PRESETS_BY_KEY[wearables.DEFAULT_PRESET_KEY])
    generated = wearables.generate_day_samples(
        user_id=device.user_id,
        device_id=device.id,
        preset=preset,
        profile=profile,
        day=day,
        until_minute=until,
    )

    existing_minutes = {
        minute
        for (minute,) in db.query(ActivitySample.minute_of_day).filter(
            ActivitySample.device_id == device.id, ActivitySample.log_date == day
        )
    }

    written = 0
    for sample in generated:
        if sample.minute_of_day in existing_minutes:
            continue
        db.add(
            ActivitySample(
                user_id=device.user_id,
                device_id=device.id,
                log_date=day,
                minute_of_day=sample.minute_of_day,
                recorded_at=sample.recorded_at,
                activity_state=sample.activity_state,
                heart_rate_bpm=sample.heart_rate_bpm,
                steps=sample.steps,
                calories_burned=sample.calories_burned,
                distance_km=sample.distance_km,
                spo2_pct=sample.spo2_pct,
            )
        )
        written += 1

    return written


def sync_range(
    db: Session,
    *,
    device: WearableDevice,
    days: int = BACKFILL_DAYS,
    end_day: date | None = None,
    now: datetime | None = None,
) -> tuple[int, int]:
    """Sync `days` days ending on `end_day`. Returns (days synced, rows written)."""
    end = end_day or date.today()
    profile = wearer_profile(db, device.user_id)

    written = 0
    for offset in range(days):
        written += sync_day(db, device=device, day=end - timedelta(days=offset), profile=profile, now=now)

    device.last_synced_at = now or datetime.now()
    device.battery_pct = _battery_for(device.preset_key, end)
    db.commit()
    return days, written


def ensure_synced(
    db: Session,
    *,
    device: WearableDevice,
    day: date,
    now: datetime | None = None,
) -> None:
    """Top a day up on read, so polling the live view advances the stream.

    Without this the dashboard would show whatever the last explicit sync
    captured and sit still, which is the opposite of what the view claims.
    """
    profile = wearer_profile(db, device.user_id)
    if sync_day(db, device=device, day=day, profile=profile, now=now):
        device.last_synced_at = now or datetime.now()
        db.commit()


# --------------------------------------------------------------------------
# Reads
# --------------------------------------------------------------------------

def samples_for_day(db: Session, user_id: int, day: date) -> list[ActivitySample]:
    return (
        db.query(ActivitySample)
        .filter(ActivitySample.user_id == user_id, ActivitySample.log_date == day)
        .order_by(ActivitySample.minute_of_day.asc())
        .all()
    )


def day_summary(db: Session, user_id: int, day: date, profile: WearerProfile) -> ActivitySummary:
    return wearables.summarise(samples_for_day(db, user_id, day), log_date=day, profile=profile)


def goals() -> dict:
    return {
        "steps": DEFAULT_STEP_GOAL,
        "active_calories": DEFAULT_ACTIVE_CALORIE_GOAL,
        "exercise_minutes": DEFAULT_EXERCISE_MINUTE_GOAL,
        "sleep_hours": DEFAULT_SLEEP_GOAL_HOURS,
    }


#: Zone boundaries as a fraction of maximum heart rate, the convention
#: consumer watches actually display. Heart-rate reserve (Karvonen) was tried
#: first and read wrong on this data: against a max of ~193 it called 83 bpm
#: "Resting", because reserve percentages stay low until genuine effort.
HR_ZONE_BOUNDS: tuple[tuple[float, str], ...] = (
    (0.40, "Resting"),
    (0.50, "Warm up"),
    (0.64, "Fat burn"),
    (0.76, "Cardio"),
)


def heart_rate_zone_bands(profile: WearerProfile) -> list[tuple[str, int, int]]:
    """The zone boundaries in bpm, as (name, min, max).

    Derived from the same `HR_ZONE_BOUNDS` that names a live reading, so the
    bands drawn behind the chart and the label on the live card can never
    disagree. Duplicating the thresholds in the client is how that drift
    starts.
    """
    bands: list[tuple[str, int, int]] = []
    lower = 0
    for bound, label in HR_ZONE_BOUNDS:
        upper = int(round(profile.max_hr * bound))
        bands.append((label, lower, upper))
        lower = upper
    bands.append(("Peak", lower, profile.max_hr))
    return bands


def zone_minutes(
    samples: Sequence[ActivitySample], profile: WearerProfile
) -> dict[str, int]:
    """Minutes spent in each zone across a day.

    Counted over stored samples, each of which is one minute, so this is the
    real figure rather than one scaled from a downsampled view.
    """
    bands = heart_rate_zone_bands(profile)
    tally = {name: 0 for name, _, _ in bands}
    for sample in samples:
        bpm = int(sample.heart_rate_bpm)
        for name, low, high in bands:
            if low <= bpm < high:
                tally[name] += 1
                break
        else:
            tally[bands[-1][0]] += 1
    return tally


def heart_rate_zone(bpm: int, profile: WearerProfile, resting: int) -> str:
    """Name the training zone the reading falls in.

    `resting` sets a floor: a reading at or below the wearer's own resting
    rate is resting whatever the percentage says.
    """
    if bpm <= resting + 2:
        return "Resting"
    pct = bpm / max(1, profile.max_hr)
    for bound, label in HR_ZONE_BOUNDS:
        if pct < bound:
            return label
    return "Peak"


def activity_calorie_credit(db: Session, user_id: int, day: date) -> float:
    """Calories the day's movement adds to the intake target, or 0.0 with no device.

    Used by the recommender so that the targets the user is advised against
    reflect what they actually did, not only what they weigh.
    """
    device = active_device(db, user_id)
    if device is None:
        return 0.0
    profile = wearer_profile(db, user_id)
    summary = day_summary(db, user_id, day, profile)
    if summary.sample_count == 0:
        return 0.0
    return wearables.credited_calories(summary.active_calories_burned)


def coach_context_line(db: Session, user_id: int, day: date) -> str | None:
    """One line of activity context for the nutrition coach's prompt."""
    device = active_device(db, user_id)
    if device is None:
        return None
    profile = wearer_profile(db, user_id)
    summary = day_summary(db, user_id, day, profile)
    if summary.sample_count == 0:
        return None

    parts = [
        f"Wearable ({device.vendor} {device.model_name}, simulated) today: "
        f"{summary.steps:,} steps, {int(summary.active_calories_burned)} active kcal, "
        f"{summary.exercise_minutes} min exercise, resting HR {summary.resting_heart_rate} bpm"
    ]
    if summary.sleep_hours:
        parts.append(f"{summary.sleep_hours:g} h sleep")
    return ", ".join(parts) + "."
