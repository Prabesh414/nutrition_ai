"""Smart-watch activity domain logic: the mock stream, roll-ups and insights.

No wearable is connected to this project. Every sample this module produces is
**synthetic** -- a deterministic simulation standing in for a real vendor SDK
(Apple HealthKit, Fitbit Web API, Garmin Connect) until one is integrated. It
is written as a seam: swap `generate_day_samples` for a vendor fetch and the
rest of the feature -- storage, roll-ups, nutrition insights, the dashboard --
is unchanged.

Two properties make the simulation usable rather than noise:

* **Deterministic.** Samples are drawn from a `random.Random` seeded on
  (user, device, calendar day, minute), so re-syncing a day reproduces it
  exactly and a reload never rewrites yesterday's history.
* **Physiologically shaped.** A day is a schedule of states (sleep, rest,
  light movement, walking, a workout), and heart rate, cadence and energy
  expenditure are derived from each state against the user's own body
  measurements rather than drawn uniformly at random.

What it is *not*: real data. Nothing here should be presented to a user as a
measurement, and the API labels every device it creates as a mock.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

# --------------------------------------------------------------------------
# Device catalogue
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class DevicePreset:
    """A selectable mock device. `intensity` scales the simulated day."""

    key: str
    vendor: str
    model_name: str
    # Multiplies step volume and workout length; a fitness watch simulates a
    # more active wearer than a basic band.
    intensity: float
    description: str


DEVICE_PRESETS: tuple[DevicePreset, ...] = (
    DevicePreset(
        key="apple_watch_s9",
        vendor="Apple",
        model_name="Watch Series 9",
        intensity=1.0,
        description="Everyday wear with closed rings and an evening workout.",
    ),
    DevicePreset(
        key="fitbit_charge_6",
        vendor="Fitbit",
        model_name="Charge 6",
        intensity=0.9,
        description="Step-led tracking with strong sleep staging.",
    ),
    DevicePreset(
        key="garmin_fr_265",
        vendor="Garmin",
        model_name="Forerunner 265",
        intensity=1.15,
        description="Training-focused: longer sessions, higher weekly load.",
    ),
    DevicePreset(
        key="galaxy_watch_6",
        vendor="Samsung",
        model_name="Galaxy Watch 6",
        intensity=1.0,
        description="Balanced activity and continuous heart-rate sampling.",
    ),
    DevicePreset(
        key="mi_band_8",
        vendor="Xiaomi",
        model_name="Smart Band 8",
        intensity=0.8,
        description="Lightweight band: a lower-activity, desk-bound profile.",
    ),
)

PRESETS_BY_KEY = {preset.key: preset for preset in DEVICE_PRESETS}
DEFAULT_PRESET_KEY = "apple_watch_s9"

#: Minutes between stored samples. One sample a minute is what a consumer
#: watch streams for heart rate, and 1,440 rows a day stays small.
SAMPLE_INTERVAL_MINUTES = 1

#: How many days of history a newly connected device backfills, so the trend
#: views are not empty on the first visit.
BACKFILL_DAYS = 7

# --------------------------------------------------------------------------
# Activity states
# --------------------------------------------------------------------------

#: state -> (MET, steps per minute, heart-rate offset above resting)
#:
#: The step rates are deliberately low outside the walking blocks. An earlier
#: version charged two steps to every seated minute and ran three long walks a
#: day, which totalled over 20,000 steps on a rest day -- roughly double what
#: an average wearer records, and enough to make the whole simulation
#: untrustworthy. A sedentary minute now contributes almost nothing, and the
#: day lands near 8,000 steps at an intensity of 1.0.
STATE_PROFILE: dict[str, tuple[float, float, float]] = {
    "sleep": (0.95, 0.0, -7.0),
    "rest": (1.3, 0.4, 5.0),
    "light": (2.1, 12.0, 14.0),
    "walk": (3.6, 96.0, 31.0),
    "workout": (7.8, 60.0, 68.0),
}

STATE_LABELS = {
    "sleep": "Asleep",
    "rest": "Resting",
    "light": "Light activity",
    "walk": "Walking",
    "workout": "Workout",
}

#: Rotating weekly training plan. `None` is a rest day.
WORKOUT_PLAN: tuple[tuple[str, int, float] | None, ...] = (
    ("Strength training", 50, 6.0),   # Monday
    ("Outdoor run", 38, 9.2),         # Tuesday
    ("Cycling", 45, 7.5),             # Wednesday
    ("HIIT session", 28, 10.0),       # Thursday
    ("Strength training", 50, 6.0),   # Friday
    ("Long run", 62, 9.6),            # Saturday
    None,                             # Sunday: rest
)

#: Energy above this intensity counts as "active". 1.5 METs is the standard
#: cut-off for sedentary behaviour, and it is what makes the figure match a
#: consumer watch. Measuring the excess over 1 MET instead counts ten hours of
#: sitting as exercise and pushed a desk day past 1,000 active kcal -- which
#: would then be credited back as food.
ACTIVE_ENERGY_MET_THRESHOLD = 1.5

RESTING_HR_FLOOR = 52
RESTING_HR_CEILING = 68


# --------------------------------------------------------------------------
# Body model
# --------------------------------------------------------------------------

def max_heart_rate(age: int) -> int:
    """Age-estimated maximum heart rate, per Tanaka et al. (2001).

    Preferred over the older `220 - age`, which overestimates for the young
    and underestimates for the old.
    """
    return int(round(208 - 0.7 * age))


@dataclass(frozen=True)
class WearerProfile:
    """The body measurements the simulation needs, with safe defaults.

    Built from the user's `Profile` when one exists so a 95 kg wearer burns
    more for the same movement than a 55 kg one.
    """

    weight_kg: float = 70.0
    height_cm: float = 172.0
    age: int = 28
    stride_m: float = 0.75
    #: Left as None to derive from `age`. Previously a plain default of 192,
    #: which only `from_profile` overrode -- so `WearerProfile(age=55)` built
    #: a 55-year-old carrying a 22-year-old's maximum, and every heart-rate
    #: zone computed from it was wrong. Deriving here keeps the two fields
    #: from disagreeing however the object is built.
    max_hr: int | None = None

    def __post_init__(self) -> None:
        if self.max_hr is None:
            object.__setattr__(self, "max_hr", max_heart_rate(self.age))

    @classmethod
    def from_profile(cls, profile) -> "WearerProfile":
        if profile is None:
            return cls()
        weight = float(profile.weight) if profile.weight and profile.weight > 0 else 70.0
        height = float(profile.height) if profile.height and profile.height > 0 else 172.0
        age = int(profile.age) if profile.age else 28
        return cls(
            weight_kg=weight,
            height_cm=height,
            age=age,
            # Walking stride is about 0.43x standing height.
            stride_m=round(height * 0.0043, 3),
        )


def _seed(user_id: int, device_id: int, day: date) -> int:
    """A stable seed for one wearer's day on one device."""
    return (user_id * 1_000_003) ^ (device_id * 7_919) ^ day.toordinal()


def resting_heart_rate(user_id: int, device_id: int, profile: WearerProfile) -> int:
    """A per-wearer resting heart rate that does not drift between syncs."""
    rng = random.Random((user_id * 31 + device_id) ^ 0x5EED)
    base = rng.randint(RESTING_HR_FLOOR, RESTING_HR_CEILING)
    # Older wearers in the simulation sit slightly higher at rest.
    return int(min(RESTING_HR_CEILING + 4, base + max(0, (profile.age - 30)) // 12))


# --------------------------------------------------------------------------
# The day's schedule
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class WorkoutWindow:
    name: str
    start_minute: int
    end_minute: int
    met: float


@dataclass(frozen=True)
class DaySchedule:
    """One day's shape, drawn once from the day's seed.

    Bedtime and waking drift night to night. Fixing them produced exactly
    7.3 hours of sleep every single day, which made the sleep figure, the
    readiness score and the trend chart all meaningless.
    """

    wake_minute: int
    bed_minute: int
    workout: WorkoutWindow | None


def day_schedule(day: date, intensity: float, rng: random.Random) -> DaySchedule:
    wake = rng.randrange(6 * 60, 7 * 60 + 15, 5)
    bed = rng.randrange(22 * 60 + 30, 23 * 60 + 50, 5)
    return DaySchedule(wake_minute=wake, bed_minute=bed, workout=workout_for(day, intensity, rng))


def workout_for(day: date, intensity: float, rng: random.Random) -> WorkoutWindow | None:
    """Pick the day's training session from the rotating weekly plan."""
    entry = WORKOUT_PLAN[day.weekday()]
    if entry is None:
        return None
    name, minutes, met = entry
    duration = max(15, int(round(minutes * intensity)))
    # Evening sessions start between 17:20 and 18:40.
    start = rng.randrange(17 * 60 + 20, 18 * 60 + 40, 5)
    return WorkoutWindow(name=name, start_minute=start, end_minute=start + duration, met=met)


def state_at(minute: int, schedule: DaySchedule, rng: random.Random) -> str:
    """The wearer's state at a given minute of the day.

    A plain waking/sleeping day with a commute, a lunch walk and an optional
    evening session. Short bursts of movement are sprinkled into otherwise
    sedentary blocks so the step curve is not a staircase.
    """
    workout = schedule.workout
    if workout and workout.start_minute <= minute < workout.end_minute:
        return "workout"

    if minute < schedule.wake_minute or minute >= schedule.bed_minute:
        return "sleep"
    if minute < schedule.wake_minute + 40:
        return "rest"                       # waking up
    if minute < schedule.wake_minute + 85:
        return "light"                      # getting ready
    if minute < schedule.wake_minute + 110:
        return "walk"                       # morning commute
    if 12 * 60 + 35 <= minute < 13 * 60:
        return "walk"                       # lunch walk
    if 17 * 60 <= minute < 17 * 60 + 20:
        return "walk"                       # evening commute
    if minute >= schedule.bed_minute - 40:
        return "rest"                       # winding down

    # Desk or sofa hours: mostly sedentary with occasional moving minutes.
    return "light" if rng.random() < 0.18 else "rest"


# --------------------------------------------------------------------------
# Sample generation
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class Sample:
    """One minute of simulated wearable telemetry."""

    recorded_at: datetime
    minute_of_day: int
    activity_state: str
    heart_rate_bpm: int
    steps: int
    calories_burned: float
    distance_km: float
    spo2_pct: float


def _kcal_per_minute(met: float, profile: WearerProfile) -> float:
    """Energy for one minute at a given intensity (3.5 ml O2/kg/min per MET)."""
    return met * 3.5 * profile.weight_kg / 200.0


def _sedentary_kcal_per_minute(profile: WearerProfile) -> float:
    """The per-minute energy floor below which a minute is not "active"."""
    return _kcal_per_minute(ACTIVE_ENERGY_MET_THRESHOLD, profile)


def generate_day_samples(
    *,
    user_id: int,
    device_id: int,
    preset: DevicePreset,
    profile: WearerProfile,
    day: date,
    until_minute: int | None = None,
) -> list[Sample]:
    """Simulate one calendar day of minute-level telemetry.

    `until_minute` truncates the day, which is what makes "today" behave like
    a live stream: only minutes that have already elapsed exist.
    """
    rng = random.Random(_seed(user_id, device_id, day))
    schedule = day_schedule(day, preset.intensity, rng)
    workout = schedule.workout
    resting_hr = resting_heart_rate(user_id, device_id, profile)

    last_minute = 24 * 60 if until_minute is None else max(0, min(24 * 60, until_minute + 1))
    samples: list[Sample] = []
    hr = float(resting_hr)

    for minute in range(0, last_minute, SAMPLE_INTERVAL_MINUTES):
        # A per-minute generator keeps a minute's values identical whether the
        # day is generated whole or extended minute by minute as it elapses.
        minute_rng = random.Random(_seed(user_id, device_id, day) ^ (minute * 2_654_435_761))
        state = state_at(minute, schedule, minute_rng)
        met, steps_per_minute, hr_offset = STATE_PROFILE[state]
        # Intensity lengthens the training session and raises daily movement;
        # it must not also raise running cadence, or a fitter wearer's long
        # run gets scaled twice and the week ends up at 26,000 steps a day.
        cadence_scale = preset.intensity

        if state == "workout" and workout is not None:
            met = workout.met
            hr_offset = 52.0 + (workout.met - 6.0) * 6.0
            steps_per_minute = 148.0 if "run" in workout.name.lower() else 24.0
            cadence_scale = 1.0

        # Heart rate eases towards its target rather than jumping, so the
        # trace looks like a cardiogram and not a square wave.
        target_hr = resting_hr + hr_offset + minute_rng.uniform(-3.5, 3.5)
        target_hr = min(target_hr, profile.max_hr)
        hr += (target_hr - hr) * 0.35
        heart_rate = int(round(max(38.0, min(float(profile.max_hr), hr))))

        steps = int(round(steps_per_minute * cadence_scale * minute_rng.uniform(0.75, 1.25)))
        steps = max(0, steps)

        calories = _kcal_per_minute(met, profile)
        distance_km = steps * profile.stride_m / 1000.0

        # Blood oxygen dips a little in deep sleep, as consumer watches report.
        spo2 = 96.4 if state == "sleep" else 97.8
        spo2 += minute_rng.uniform(-0.8, 1.1)

        samples.append(
            Sample(
                recorded_at=datetime.combine(day, time(minute // 60, minute % 60)),
                minute_of_day=minute,
                activity_state=state,
                heart_rate_bpm=heart_rate,
                steps=steps,
                calories_burned=round(calories, 3),
                distance_km=round(distance_km, 5),
                spo2_pct=round(min(100.0, spo2), 1),
            )
        )

    return samples


def instantaneous_reading(
    *,
    user_id: int,
    device_id: int,
    day: date,
    minute_of_day: int,
    second: int,
    base_heart_rate: int,
) -> int:
    """A sub-minute heart-rate tick for the live view.

    Stored samples are one a minute, which makes a live readout look frozen.
    This jitters the current minute's value on a five-second bucket so the
    number moves the way a watch face does, deterministically for any given
    instant. It is presentation only: nothing derived from it is stored.
    """
    bucket = second // 5
    rng = random.Random(_seed(user_id, device_id, day) ^ (minute_of_day << 8) ^ bucket)
    return int(max(38, round(base_heart_rate + rng.uniform(-2.5, 2.5))))


# --------------------------------------------------------------------------
# Roll-ups
# --------------------------------------------------------------------------

@dataclass
class WorkoutSession:
    name: str
    started_at: datetime
    ended_at: datetime
    duration_minutes: int
    calories_burned: float
    avg_heart_rate: int
    peak_heart_rate: int
    distance_km: float
    steps: int


@dataclass
class ActivitySummary:
    """A calendar day of telemetry rolled up for the dashboard."""

    log_date: date
    steps: int = 0
    distance_km: float = 0.0
    total_calories_burned: float = 0.0
    active_calories_burned: float = 0.0
    active_minutes: int = 0
    exercise_minutes: int = 0
    stand_hours: int = 0
    avg_heart_rate: int = 0
    resting_heart_rate: int = 0
    max_heart_rate: int = 0
    avg_spo2_pct: float = 0.0
    sleep_hours: float = 0.0
    sleep_quality_pct: float = 0.0
    sample_count: int = 0
    last_sample_at: datetime | None = None
    hourly_steps: list[int] = field(default_factory=lambda: [0] * 24)
    hourly_heart_rate: list[int] = field(default_factory=lambda: [0] * 24)
    hourly_distance_km: list[float] = field(default_factory=lambda: [0.0] * 24)
    #: Per-hour heart-rate range. Apple Health draws the day as min-max bars
    #: rather than a line, because the signal is sampled sparsely and in
    #: bursts: a polyline through those samples draws a precision the data
    #: does not have. The range is the honest shape.
    hourly_hr_min: list[int] = field(default_factory=lambda: [0] * 24)
    hourly_hr_max: list[int] = field(default_factory=lambda: [0] * 24)
    hourly_active_calories: list[float] = field(default_factory=lambda: [0.0] * 24)
    #: The state the wearer spent most of each hour in, for labelling the
    #: clock dial. Derived here rather than in the client, which only ever
    #: receives a downsampled view of the day and would undercount.
    hourly_state: list[str] = field(default_factory=lambda: ["rest"] * 24)
    workouts: list[WorkoutSession] = field(default_factory=list)


#: Steps in a minute at or above which the minute counts as "active".
ACTIVE_MINUTE_STEP_THRESHOLD = 60

#: A goal set is what makes the rings mean anything. These are the common
#: consumer defaults, not clinical targets.
DEFAULT_STEP_GOAL = 10_000
DEFAULT_ACTIVE_CALORIE_GOAL = 500.0
DEFAULT_EXERCISE_MINUTE_GOAL = 30
DEFAULT_SLEEP_GOAL_HOURS = 8.0


def summarise(samples, *, log_date: date, profile: WearerProfile) -> ActivitySummary:
    """Roll minute-level samples up into one day.

    Accepts anything with the sample attributes, so it works on both the
    generated `Sample` objects and the stored ORM rows.
    """
    summary = ActivitySummary(log_date=log_date)
    if not samples:
        return summary

    sedentary_kcal = _sedentary_kcal_per_minute(profile)
    heart_rates: list[int] = []
    sleeping_hrs: list[int] = []
    spo2_values: list[float] = []
    hourly_hr: list[list[int]] = [[] for _ in range(24)]
    hourly_states: list[dict[str, int]] = [{} for _ in range(24)]
    active_hours: set[int] = set()
    sleep_minutes = 0

    for sample in samples:
        hour = sample.minute_of_day // 60
        summary.steps += int(sample.steps)
        summary.distance_km += float(sample.distance_km)
        summary.total_calories_burned += float(sample.calories_burned)
        summary.active_calories_burned += max(0.0, float(sample.calories_burned) - sedentary_kcal)
        summary.hourly_steps[hour] += int(sample.steps)
        summary.hourly_distance_km[hour] += float(sample.distance_km)
        summary.hourly_active_calories[hour] += max(
            0.0, float(sample.calories_burned) - sedentary_kcal
        )
        hourly_states[hour][sample.activity_state] = (
            hourly_states[hour].get(sample.activity_state, 0) + 1
        )
        hourly_hr[hour].append(int(sample.heart_rate_bpm))
        heart_rates.append(int(sample.heart_rate_bpm))
        spo2_values.append(float(sample.spo2_pct))

        if sample.activity_state == "sleep":
            sleep_minutes += SAMPLE_INTERVAL_MINUTES
            sleeping_hrs.append(int(sample.heart_rate_bpm))
        if sample.activity_state in ("walk", "workout") or sample.steps >= ACTIVE_MINUTE_STEP_THRESHOLD:
            summary.active_minutes += SAMPLE_INTERVAL_MINUTES
        if sample.activity_state == "workout":
            summary.exercise_minutes += SAMPLE_INTERVAL_MINUTES
        if sample.steps > 0 and sample.activity_state != "sleep":
            active_hours.add(hour)

    summary.sample_count = len(heart_rates)
    summary.last_sample_at = max(sample.recorded_at for sample in samples)
    summary.avg_heart_rate = int(round(sum(heart_rates) / len(heart_rates)))
    summary.max_heart_rate = max(heart_rates)
    # A resting rate taken from the lowest sleeping decile matches how watches
    # report it; without sleep in the window the lowest waking reading is used.
    pool = sorted(sleeping_hrs) if sleeping_hrs else sorted(heart_rates)
    window = max(1, len(pool) // 10)
    summary.resting_heart_rate = int(round(sum(pool[:window]) / window))
    summary.avg_spo2_pct = round(sum(spo2_values) / len(spo2_values), 1)
    summary.stand_hours = len(active_hours)
    summary.sleep_hours = round(sleep_minutes / 60.0, 2)
    summary.hourly_heart_rate = [
        int(round(sum(values) / len(values))) if values else 0 for values in hourly_hr
    ]
    summary.hourly_hr_min = [min(values) if values else 0 for values in hourly_hr]
    summary.hourly_hr_max = [max(values) if values else 0 for values in hourly_hr]
    summary.hourly_distance_km = [round(value, 3) for value in summary.hourly_distance_km]
    summary.hourly_active_calories = [round(value, 1) for value in summary.hourly_active_calories]
    # An hour with a workout in it is labelled by the workout even if resting
    # minutes outnumber it, because that is the fact worth surfacing: ranking
    # purely by count would label a 25-minute run as "Resting".
    _STATE_PRIORITY = {"workout": 3, "walk": 2, "sleep": 1, "light": 0, "rest": 0}
    summary.hourly_state = [
        max(counts, key=lambda state: (_STATE_PRIORITY.get(state, 0), counts[state]))
        if counts
        else "rest"
        for counts in hourly_states
    ]

    if sleeping_hrs:
        # Quality proxy: how settled the sleeping heart rate was. Stated as a
        # heuristic because a wrist sensor cannot stage sleep from HR alone.
        spread = max(sleeping_hrs) - min(sleeping_hrs)
        duration_score = min(1.0, summary.sleep_hours / DEFAULT_SLEEP_GOAL_HOURS)
        settle_score = max(0.0, 1.0 - spread / 40.0)
        summary.sleep_quality_pct = round((duration_score * 0.65 + settle_score * 0.35) * 100, 1)

    summary.distance_km = round(summary.distance_km, 2)
    summary.total_calories_burned = round(summary.total_calories_burned, 1)
    summary.active_calories_burned = round(summary.active_calories_burned, 1)
    summary.workouts = extract_sessions(samples)
    return summary


def extract_sessions(samples) -> list[WorkoutSession]:
    """Group contiguous `workout` minutes into named training sessions."""
    sessions: list[WorkoutSession] = []
    block: list = []

    def close(block_samples: list) -> None:
        if not block_samples:
            return
        heart_rates = [int(s.heart_rate_bpm) for s in block_samples]
        steps = sum(int(s.steps) for s in block_samples)
        minutes = len(block_samples) * SAMPLE_INTERVAL_MINUTES
        # The session's name is inferred from its cadence, because the stored
        # rows carry a state rather than the vendor's workout label.
        cadence = steps / max(1, minutes)
        if cadence > 120:
            name = "Run"
        elif cadence > 60:
            name = "Cardio"
        elif cadence > 20:
            name = "Cycling"
        else:
            name = "Strength training"
        sessions.append(
            WorkoutSession(
                name=name,
                started_at=block_samples[0].recorded_at,
                ended_at=block_samples[-1].recorded_at + timedelta(minutes=SAMPLE_INTERVAL_MINUTES),
                duration_minutes=minutes,
                calories_burned=round(sum(float(s.calories_burned) for s in block_samples), 1),
                avg_heart_rate=int(round(sum(heart_rates) / len(heart_rates))),
                peak_heart_rate=max(heart_rates),
                distance_km=round(sum(float(s.distance_km) for s in block_samples), 2),
                steps=steps,
            )
        )

    for sample in sorted(samples, key=lambda s: s.minute_of_day):
        if sample.activity_state == "workout":
            block.append(sample)
        else:
            close(block)
            block = []
    close(block)
    return sessions


# --------------------------------------------------------------------------
# Nutrition interpretation -- why this feature exists
# --------------------------------------------------------------------------

#: Grams of extra protein recommended per 100 active kcal, within the range
#: commonly used for recovery after endurance or resistance work.
PROTEIN_G_PER_100_ACTIVE_KCAL = 1.6

#: Extra fluid recommended per 100 active kcal (~0.5 L per hour of training).
WATER_ML_PER_100_ACTIVE_KCAL = 120.0

#: Only this share of active calories is added back to the intake target. A
#: watch over-reports expenditure, and eating back every burned calorie is the
#: classic way a tracked deficit quietly disappears.
ACTIVITY_CREDIT_FACTOR = 0.65

#: Active calories below this are ordinary daily movement already covered by
#: the profile's activity multiplier, so they earn no extra intake.
ACTIVITY_CREDIT_FLOOR_KCAL = 150.0


@dataclass
class ActivityNutritionInsight:
    base_target_calories: float
    active_calories_burned: float
    credited_calories: float
    adjusted_target_calories: float
    extra_protein_g: float
    extra_water_ml: float
    readiness_score: float
    readiness_label: str
    headline: str
    tips: list[str]


def credited_calories(active_calories: float) -> float:
    """Calories from activity that may be added to the day's intake target."""
    surplus = max(0.0, active_calories - ACTIVITY_CREDIT_FLOOR_KCAL)
    return round(surplus * ACTIVITY_CREDIT_FACTOR, 1)


def readiness(summary: ActivitySummary, profile: WearerProfile) -> tuple[float, str]:
    """A 0-100 readiness proxy from sleep, resting HR and the day's load.

    A heuristic, not a validated recovery score: it blends three signals a
    wrist device can actually observe and nothing else.
    """
    # Sleep ramps from nothing at four hours to full credit at the goal. A
    # plain ratio against the goal is too forgiving: five hours would still
    # score 0.63 and the day would read "Ready", which it is not. Zero hours
    # means the night has not been recorded rather than that it was skipped,
    # so it scores neutrally instead of worst.
    if summary.sleep_hours <= 0:
        sleep_component = 0.6
    else:
        span = max(0.1, DEFAULT_SLEEP_GOAL_HOURS - 4.0)
        sleep_component = max(0.0, min(1.0, (summary.sleep_hours - 4.0) / span))
    expected_rhr = resting_hr_reference(profile)
    drift = summary.resting_heart_rate - expected_rhr if summary.resting_heart_rate else 0
    rhr_component = max(0.0, min(1.0, 1.0 - drift / 15.0))
    load_component = max(0.0, 1.0 - max(0, summary.exercise_minutes - 60) / 90.0)

    score = round((sleep_component * 0.5 + rhr_component * 0.3 + load_component * 0.2) * 100, 1)
    if score >= 80:
        label = "Primed"
    elif score >= 65:
        label = "Ready"
    elif score >= 50:
        label = "Moderate"
    else:
        label = "Take it easy"
    return score, label


def resting_hr_reference(profile: WearerProfile) -> int:
    """A rough expected resting heart rate for the wearer's age."""
    return int(round(58 + max(0, profile.age - 30) * 0.12))


def nutrition_insight(
    summary: ActivitySummary,
    *,
    base_target_calories: float,
    fitness_goal: str,
    profile: WearerProfile,
) -> ActivityNutritionInsight:
    """Translate a day of movement into what it means for the day's eating.

    This is the point of the whole feature: the watch's numbers only matter
    here if they change the intake target, the protein ask or the fluid ask.
    """
    credit = credited_calories(summary.active_calories_burned)
    adjusted = round(base_target_calories + credit, 0)
    score, label = readiness(summary, profile)

    extra_protein = round(summary.active_calories_burned / 100.0 * PROTEIN_G_PER_100_ACTIVE_KCAL, 1)
    extra_water = round(summary.active_calories_burned / 100.0 * WATER_ML_PER_100_ACTIVE_KCAL, 0)

    goal = (fitness_goal or "Maintain Weight").strip()
    if credit <= 0:
        headline = (
            f"{int(summary.active_calories_burned)} active kcal is ordinary daily movement, "
            f"already priced into your {int(base_target_calories)} kcal target."
        )
    elif goal == "Lose Weight":
        headline = (
            f"{int(summary.active_calories_burned)} active kcal earns back {int(credit)} kcal. "
            f"Eat to {int(adjusted)} kcal and the deficit you set still holds."
        )
    elif goal == "Gain Weight":
        headline = (
            f"You burned {int(summary.active_calories_burned)} active kcal, so a surplus needs "
            f"{int(adjusted)} kcal today rather than {int(base_target_calories)}."
        )
    else:
        headline = (
            f"{int(summary.active_calories_burned)} active kcal lifts today's maintenance "
            f"target to about {int(adjusted)} kcal."
        )

    tips: list[str] = []
    if summary.exercise_minutes >= 20:
        tips.append(
            f"You trained for {summary.exercise_minutes} minutes. Aim for roughly "
            f"{extra_protein:g} g of protein above your usual target, most of it within a few "
            "hours of the session."
        )
    if extra_water >= 200:
        tips.append(
            f"Add about {int(extra_water)} ml of water on top of your hydration goal to cover "
            "what the session cost you."
        )
    if summary.sleep_hours and summary.sleep_hours < 6.5:
        tips.append(
            f"Only {summary.sleep_hours:g} h of sleep. Short sleep raises appetite signalling, so "
            "front-load protein and fibre today rather than trusting hunger cues."
        )
    if summary.steps < 4000 and summary.exercise_minutes == 0:
        tips.append(
            f"{summary.steps:,} steps and no logged session — a low-output day. Holding to the "
            "base target rather than the adjusted one is the safer call."
        )
    if score < 55:
        tips.append(
            "Readiness is low. Prioritise carbohydrate at your next meal and keep today's "
            "training easy."
        )
    if not tips:
        tips.append(
            "Activity is in a normal range for you — no adjustment needed beyond your usual plan."
        )

    return ActivityNutritionInsight(
        base_target_calories=round(base_target_calories, 0),
        active_calories_burned=summary.active_calories_burned,
        credited_calories=credit,
        adjusted_target_calories=adjusted,
        extra_protein_g=extra_protein,
        extra_water_ml=extra_water,
        readiness_score=score,
        readiness_label=label,
        headline=headline,
        tips=tips,
    )
