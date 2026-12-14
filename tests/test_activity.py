"""Tests for the live activity tracker.

The data is simulated, so these assert the properties the feature actually
promises: determinism, day scoping, ownership, idempotent syncing, and that
the numbers move the nutrition targets the rest of the app plans against.
"""
from datetime import date, datetime, timedelta

import pytest

from backend import wearables
from backend.wearables import DevicePreset, WearerProfile

TODAY = date.today()
PRESET = wearables.PRESETS_BY_KEY["apple_watch_s9"]
PROFILE = WearerProfile(weight_kg=72.0, height_cm=176.0, age=27)


def connect(client, headers, preset_key="apple_watch_s9", backfill_days=7):
    response = client.post(
        "/api/v1/activity/devices",
        json={"preset_key": preset_key, "backfill_days": backfill_days},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# Simulation
# ---------------------------------------------------------------------------

def test_generated_day_is_deterministic():
    """The same wearer, device and day must reproduce exactly.

    Without this a page refresh would silently rewrite yesterday's history,
    and no trend the dashboard draws would mean anything.
    """
    first = wearables.generate_day_samples(
        user_id=4, device_id=2, preset=PRESET, profile=PROFILE, day=date(2026, 6, 10)
    )
    second = wearables.generate_day_samples(
        user_id=4, device_id=2, preset=PRESET, profile=PROFILE, day=date(2026, 6, 10)
    )
    assert [s.heart_rate_bpm for s in first] == [s.heart_rate_bpm for s in second]
    assert [s.steps for s in first] == [s.steps for s in second]


def test_different_days_and_wearers_differ():
    """Determinism must not collapse into every day looking identical."""
    monday = wearables.generate_day_samples(
        user_id=4, device_id=2, preset=PRESET, profile=PROFILE, day=date(2026, 6, 8)
    )
    tuesday = wearables.generate_day_samples(
        user_id=4, device_id=2, preset=PRESET, profile=PROFILE, day=date(2026, 6, 9)
    )
    other_wearer = wearables.generate_day_samples(
        user_id=9, device_id=2, preset=PRESET, profile=PROFILE, day=date(2026, 6, 8)
    )
    assert sum(s.steps for s in monday) != sum(s.steps for s in tuesday)
    assert sum(s.steps for s in monday) != sum(s.steps for s in other_wearer)


def test_truncating_a_day_matches_its_prefix():
    """A partially elapsed day must be a prefix of the finished one.

    This is what lets the live view extend minute by minute without the
    already-stored part of the day changing underneath it.
    """
    whole = wearables.generate_day_samples(
        user_id=1, device_id=1, preset=PRESET, profile=PROFILE, day=date(2026, 6, 11)
    )
    partial = wearables.generate_day_samples(
        user_id=1,
        device_id=1,
        preset=PRESET,
        profile=PROFILE,
        day=date(2026, 6, 11),
        until_minute=600,
    )
    assert len(partial) == 601
    assert [s.heart_rate_bpm for s in partial] == [s.heart_rate_bpm for s in whole[:601]]


def test_heavier_wearer_burns_more_for_the_same_day():
    """Energy must come from the wearer's body, not a constant."""
    light = wearables.generate_day_samples(
        user_id=3, device_id=1, preset=PRESET,
        profile=WearerProfile(weight_kg=55.0), day=date(2026, 6, 9),
    )
    heavy = wearables.generate_day_samples(
        user_id=3, device_id=1, preset=PRESET,
        profile=WearerProfile(weight_kg=95.0), day=date(2026, 6, 9),
    )
    assert sum(s.calories_burned for s in heavy) > sum(s.calories_burned for s in light) * 1.5


def test_a_rest_day_has_no_workout_block():
    """Sunday is a rest day in the plan; nothing should be labelled a workout."""
    sunday = date(2026, 6, 14)
    assert sunday.weekday() == 6
    samples = wearables.generate_day_samples(
        user_id=2, device_id=1, preset=PRESET, profile=PROFILE, day=sunday
    )
    assert all(s.activity_state != "workout" for s in samples)
    assert wearables.extract_sessions(samples) == []


def test_summary_separates_active_from_resting_energy():
    samples = wearables.generate_day_samples(
        user_id=5, device_id=1, preset=PRESET, profile=PROFILE, day=date(2026, 6, 9)
    )
    summary = wearables.summarise(samples, log_date=date(2026, 6, 9), profile=PROFILE)

    assert summary.sample_count == 1440
    assert summary.active_calories_burned < summary.total_calories_burned
    assert 5.5 <= summary.sleep_hours <= 9.0
    assert summary.resting_heart_rate < summary.avg_heart_rate < summary.max_heart_rate
    assert sum(summary.hourly_steps) == summary.steps
    assert summary.exercise_minutes > 0


def test_hourly_breakdowns_sum_to_the_day_totals():
    """The clock dial reads these 24 buckets; they must reconcile with the day.

    If the per-hour figures and the headline totals disagree, the dial and the
    stat tiles above it contradict each other on the same screen.
    """
    day = date(2026, 6, 9)
    samples = wearables.generate_day_samples(
        user_id=7, device_id=1, preset=PRESET, profile=PROFILE, day=day
    )
    summary = wearables.summarise(samples, log_date=day, profile=PROFILE)

    assert len(summary.hourly_steps) == 24
    assert len(summary.hourly_distance_km) == 24
    assert len(summary.hourly_active_calories) == 24
    assert len(summary.hourly_state) == 24

    assert sum(summary.hourly_steps) == summary.steps
    assert sum(summary.hourly_distance_km) == pytest.approx(summary.distance_km, abs=0.02)
    assert sum(summary.hourly_active_calories) == pytest.approx(
        summary.active_calories_burned, abs=0.5
    )


def test_an_hour_containing_a_workout_is_labelled_by_it():
    """Ranking states purely by count would label a 25-minute run "Resting"."""
    day = date(2026, 6, 9)       # Tuesday: a run day in the plan
    samples = wearables.generate_day_samples(
        user_id=7, device_id=1, preset=PRESET, profile=PROFILE, day=day
    )
    summary = wearables.summarise(samples, log_date=day, profile=PROFILE)

    workout_hours = {s.minute_of_day // 60 for s in samples if s.activity_state == "workout"}
    assert workout_hours
    for hour in workout_hours:
        assert summary.hourly_state[hour] == "workout"


def test_night_hours_are_labelled_as_sleep():
    day = date(2026, 6, 9)
    samples = wearables.generate_day_samples(
        user_id=7, device_id=1, preset=PRESET, profile=PROFILE, day=day
    )
    summary = wearables.summarise(samples, log_date=day, profile=PROFILE)
    # 02:00-04:00 is squarely inside any simulated night.
    assert summary.hourly_state[2] == "sleep"
    assert summary.hourly_state[3] == "sleep"
    assert summary.hourly_steps[3] == 0


def test_summary_of_an_empty_day_is_zeroed_not_an_error():
    summary = wearables.summarise([], log_date=TODAY, profile=PROFILE)
    assert summary.sample_count == 0
    assert summary.steps == 0
    assert summary.last_sample_at is None
    assert summary.hourly_state == ["rest"] * 24
    assert summary.hourly_active_calories == [0.0] * 24


# ---------------------------------------------------------------------------
# Calorie credit
# ---------------------------------------------------------------------------

def test_ordinary_movement_earns_no_extra_calories():
    """Everyday steps are already priced into the profile's activity multiplier.

    Crediting them again would hand the user a second helping of the same
    energy and quietly erase the deficit they chose.
    """
    assert wearables.credited_calories(120.0) == 0.0
    assert wearables.credited_calories(wearables.ACTIVITY_CREDIT_FLOOR_KCAL) == 0.0


def test_only_part_of_a_real_burn_is_credited():
    credit = wearables.credited_calories(650.0)
    assert credit == pytest.approx((650.0 - 150.0) * 0.65, abs=0.1)
    assert credit < 650.0


def test_insight_scales_protein_and_water_with_the_burn():
    summary = wearables.ActivitySummary(
        log_date=TODAY,
        active_calories_burned=600.0,
        exercise_minutes=45,
        sleep_hours=7.5,
        resting_heart_rate=58,
        steps=12_000,
    )
    insight = wearables.nutrition_insight(
        summary, base_target_calories=2200.0, fitness_goal="Lose Weight", profile=PROFILE
    )
    assert insight.adjusted_target_calories > 2200.0
    assert insight.extra_protein_g == pytest.approx(9.6, abs=0.1)
    assert insight.extra_water_ml == pytest.approx(720.0, abs=1.0)
    assert "deficit" in insight.headline
    assert any("protein" in tip for tip in insight.tips)


def test_short_sleep_is_called_out():
    summary = wearables.ActivitySummary(
        log_date=TODAY, active_calories_burned=300.0, sleep_hours=5.0, resting_heart_rate=62
    )
    insight = wearables.nutrition_insight(
        summary, base_target_calories=2000.0, fitness_goal="Maintain Weight", profile=PROFILE
    )
    assert any("sleep" in tip.lower() for tip in insight.tips)
    assert insight.readiness_score < 70


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

def test_available_devices_are_listed_without_pairing(client, register_user):
    headers, _ = register_user()
    response = client.get("/api/v1/activity/devices/available", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert len(body) == len(wearables.DEVICE_PRESETS)
    assert {"key", "vendor", "model_name", "description"} <= set(body[0])


def test_live_without_a_device_is_not_an_error(client, register_user):
    """A missing watch is a normal state, not a failure the UI must catch."""
    headers, _ = register_user()
    response = client.get("/api/v1/activity/live", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["connected"] is False
    assert body["device"] is None
    assert body["steps_today"] == 0


def test_connect_backfills_history_and_reports_a_mock(client, register_user):
    headers, _ = register_user()
    body = connect(client, headers, backfill_days=7)

    assert body["device"]["is_mock"] is True
    assert body["device"]["vendor"] == "Apple"
    assert body["synced_days"] == 7
    assert body["samples_written"] > 6 * 1440   # six whole days plus part of today
    assert body["summary"]["log_date"] == TODAY.isoformat()


def test_live_readout_streams_the_current_minute(client, register_user):
    headers, _ = register_user()
    connect(client, headers, backfill_days=1)

    response = client.get("/api/v1/activity/live", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["connected"] is True
    assert body["is_live"] is True
    assert 38 <= body["heart_rate_bpm"] <= 210
    assert body["activity_label"]
    assert body["heart_rate_zone"] in {"Resting", "Warm up", "Fat burn", "Cardio", "Peak"}
    assert len(body["recent_heart_rates"]) <= 60


def test_resync_is_idempotent(client, register_user):
    """Re-syncing a day must top it up, never stack a second copy on it."""
    headers, _ = register_user()
    connect(client, headers, backfill_days=3)

    before = client.get("/api/v1/activity/summary", headers=headers).json()
    resync = client.post("/api/v1/activity/sync?days=3", headers=headers)
    assert resync.status_code == 200
    after = client.get("/api/v1/activity/summary", headers=headers).json()

    # Only minutes that elapsed between the two calls may be added.
    assert after["sample_count"] - before["sample_count"] <= 2
    assert after["steps"] >= before["steps"]


def test_summary_is_scoped_to_a_calendar_day(client, register_user):
    headers, _ = register_user()
    connect(client, headers, backfill_days=7)
    yesterday = (TODAY - timedelta(days=1)).isoformat()

    today_body = client.get("/api/v1/activity/summary", headers=headers).json()
    past_body = client.get(f"/api/v1/activity/summary?log_date={yesterday}", headers=headers).json()

    assert past_body["log_date"] == yesterday
    assert past_body["sample_count"] == 1440      # a finished day
    assert today_body["sample_count"] < 1440 or TODAY != date.today()
    assert past_body["steps"] != today_body["steps"]


def test_future_days_hold_no_telemetry(client, register_user):
    """A watch cannot have recorded tomorrow."""
    headers, _ = register_user()
    connect(client, headers, backfill_days=1)
    tomorrow = (TODAY + timedelta(days=1)).isoformat()

    body = client.get(f"/api/v1/activity/summary?log_date={tomorrow}", headers=headers).json()
    assert body["sample_count"] == 0
    assert body["steps"] == 0


def test_samples_endpoint_downsamples(client, register_user):
    headers, _ = register_user()
    connect(client, headers, backfill_days=2)
    yesterday = (TODAY - timedelta(days=1)).isoformat()

    fine = client.get(
        f"/api/v1/activity/samples?log_date={yesterday}&resolution_minutes=1", headers=headers
    ).json()
    coarse = client.get(
        f"/api/v1/activity/samples?log_date={yesterday}&resolution_minutes=15", headers=headers
    ).json()
    assert len(fine) == 1440
    assert len(coarse) == 96


def test_history_averages_only_days_that_have_telemetry(client, register_user):
    """A 30-day window over 7 days of data must not divide the average by 30."""
    headers, _ = register_user()
    connect(client, headers, backfill_days=7)

    body = client.get("/api/v1/activity/history?days=30", headers=headers).json()
    assert body["period_days"] == 30
    assert len(body["days"]) == 30
    assert body["avg_steps"] > 3000
    assert sum(1 for day in body["days"] if day["steps"] > 0) <= 8


def test_insights_raise_the_target_and_quote_the_profile(client, register_user):
    headers, _ = register_user()
    client.put(
        "/api/v1/profile",
        json={
            "age": 27, "gender": "Male", "height": 176, "weight": 72,
            "activity_level": "Moderately Active", "fitness_goal": "Lose Weight",
            "dietary_preference": "None",
        },
        headers=headers,
    )
    connect(client, headers, backfill_days=1)

    body = client.get("/api/v1/activity/insights", headers=headers).json()
    assert body["has_device"] is True
    assert body["base_target_calories"] > 0
    assert body["adjusted_target_calories"] >= body["base_target_calories"]
    assert body["credited_calories"] < body["active_calories_burned"] or body["credited_calories"] == 0
    assert body["readiness_label"] in {"Primed", "Ready", "Moderate", "Take it easy"}
    assert body["tips"]


def test_insights_without_a_device_fall_back_to_the_profile(client, register_user):
    headers, _ = register_user()
    body = client.get("/api/v1/activity/insights", headers=headers).json()
    assert body["has_device"] is False
    assert body["adjusted_target_calories"] == body["base_target_calories"]
    assert body["readiness_label"] == "No device"


def test_one_user_cannot_see_or_delete_another_users_device(client, register_user):
    """Another user's device must 404, so ids cannot be probed."""
    owner_headers, _ = register_user()
    intruder_headers, _ = register_user()
    device_id = connect(client, owner_headers, backfill_days=1)["device"]["id"]

    assert client.delete(f"/api/v1/activity/devices/{device_id}", headers=intruder_headers).status_code == 404
    assert client.get("/api/v1/activity/live", headers=intruder_headers).json()["connected"] is False
    assert client.get("/api/v1/activity/devices", headers=intruder_headers).json() == []


def test_disconnecting_removes_the_telemetry_it_produced(client, register_user):
    headers, _ = register_user()
    device_id = connect(client, headers, backfill_days=3)["device"]["id"]

    assert client.delete(f"/api/v1/activity/devices/{device_id}", headers=headers).status_code == 204
    assert client.get("/api/v1/activity/devices", headers=headers).json() == []
    assert client.get("/api/v1/activity/summary", headers=headers).json()["sample_count"] == 0
    assert client.get("/api/v1/activity/live", headers=headers).json()["connected"] is False


def test_connecting_a_second_watch_retires_the_first(client, register_user):
    """Two active watches would double-count every step of the same day."""
    headers, _ = register_user()
    connect(client, headers, preset_key="apple_watch_s9", backfill_days=1)
    connect(client, headers, preset_key="garmin_fr_265", backfill_days=1)

    devices = client.get("/api/v1/activity/devices", headers=headers).json()
    assert len(devices) == 2
    assert [d["is_active"] for d in devices].count(True) == 1

    live = client.get("/api/v1/activity/live", headers=headers).json()
    assert live["device"]["vendor"] == "Garmin"


def test_unknown_device_is_rejected(client, register_user):
    headers, _ = register_user()
    response = client.post(
        "/api/v1/activity/devices", json={"preset_key": "not-a-watch"}, headers=headers
    )
    assert response.status_code == 422


def test_sync_without_a_device_is_404(client, register_user):
    headers, _ = register_user()
    assert client.post("/api/v1/activity/sync", headers=headers).status_code == 404


def test_every_activity_endpoint_requires_authentication(client):
    for path in ("/api/v1/activity/live", "/api/v1/activity/summary", "/api/v1/activity/insights",
                 "/api/v1/activity/history", "/api/v1/activity/devices"):
        assert client.get(path).status_code == 401, path


# ---------------------------------------------------------------------------
# Integration with the rest of the app
# ---------------------------------------------------------------------------

def test_recommendations_credit_the_days_training(client, register_user):
    """The watch must move the target the recommender plans against."""
    headers, _ = register_user()
    client.put(
        "/api/v1/profile",
        json={
            "age": 27, "gender": "Male", "height": 176, "weight": 72,
            "activity_level": "Moderately Active", "fitness_goal": "Maintain Weight",
            "dietary_preference": "None",
        },
        headers=headers,
    )
    connect(client, headers, backfill_days=1)

    with_activity = client.get("/api/v1/recommendations?use_activity=true", headers=headers).json()
    without = client.get("/api/v1/recommendations?use_activity=false", headers=headers).json()

    assert (
        with_activity["daily_targets"]["calories"] >= without["daily_targets"]["calories"]
    )
    assert with_activity["recommendations"]


def test_coach_sees_the_connected_watch(client, register_user):
    headers, _ = register_user()
    connect(client, headers, backfill_days=1)

    response = client.post("/api/v1/chat", json={"message": "How many steps have I done?"}, headers=headers)
    assert response.status_code == 200
    reply = response.json()["reply"]
    assert "steps" in reply.lower()


def test_coach_says_so_when_no_watch_is_paired(client, register_user):
    headers, _ = register_user()
    response = client.post(
        "/api/v1/chat", json={"message": "How was my workout today?"}, headers=headers
    )
    assert response.status_code == 200
    assert "watch" in response.json()["reply"].lower()


# ---------------------------------------------------------------------------
# The daily summary, which drives the dashboard calorie bar
# ---------------------------------------------------------------------------

# A completed day. Today's credit depends on the hour the suite happens to
# run: before the wearer has burned past the 150 kcal floor it is correctly
# zero, which would make these assertions pass or fail by the clock.
YESTERDAY = (TODAY - timedelta(days=1)).isoformat()


def test_daily_summary_is_untouched_for_a_user_with_no_device(client, register_user):
    """Nobody who has not connected a watch sees their calorie goal move."""
    headers, _ = register_user()
    body = client.get("/api/v1/meals/summary", headers=headers).json()
    assert body["activity_bonus_calories"] == 0.0
    assert body["targets"]["calories"] == body["base_target_calories"]


def test_activity_raises_the_daily_target_and_itemises_the_adjustment(
    client, register_user
):
    """The dashboard bar must agree with the activity tab, and say why.

    Every mainstream tracker that moves the goal with activity -- MyFitnessPal,
    Fitbit, Lose It!, Cronometer -- shows the adjustment as its own figure. A
    goal that changes with no stated reason reads as a defect.
    """
    headers, _ = register_user()
    connect(client, headers)

    body = client.get(
        "/api/v1/meals/summary", params={"log_date": YESTERDAY}, headers=headers
    ).json()
    bonus = body["activity_bonus_calories"]
    base = body["base_target_calories"]

    assert bonus > 0, "a full day of movement should credit some active energy"
    assert body["targets"]["calories"] == pytest.approx(base + bonus)

    # The credit is the discounted figure, never the raw burn: wearable
    # estimates run optimistic and ours are simulated outright.
    activity = client.get(
        "/api/v1/activity/summary", params={"log_date": YESTERDAY}, headers=headers
    ).json()
    assert bonus < activity["active_calories_burned"]
    assert bonus == pytest.approx(
        wearables.credited_calories(activity["active_calories_burned"]), abs=1.0
    )


def test_the_adjustment_can_be_turned_off(client, register_user):
    """`use_activity=false` returns the unmoved goal, for a client that wants it."""
    headers, _ = register_user()
    connect(client, headers)

    body = client.get(
        "/api/v1/meals/summary",
        params={"log_date": YESTERDAY, "use_activity": "false"},
        headers=headers,
    ).json()
    assert body["activity_bonus_calories"] == 0.0
    assert body["targets"]["calories"] == body["base_target_calories"]


def test_remaining_calories_account_for_the_activity_bonus(client, register_user):
    """`remaining` is what the user reads; it must use the moved target."""
    headers, _ = register_user()
    connect(client, headers)

    body = client.get(
        "/api/v1/meals/summary", params={"log_date": YESTERDAY}, headers=headers
    ).json()
    expected = body["targets"]["calories"] - body["consumed"]["calories"]
    assert body["remaining"]["calories"] == pytest.approx(max(0.0, expected))


def test_the_dashboard_and_the_activity_tab_never_state_different_targets(
    client, register_user
):
    """The inconsistency this whole adjustment exists to remove, asserted."""
    headers, _ = register_user()
    connect(client, headers)

    summary = client.get("/api/v1/meals/summary", headers=headers).json()
    insights = client.get("/api/v1/activity/insights", headers=headers).json()

    assert summary["targets"]["calories"] == pytest.approx(
        insights["adjusted_target_calories"], abs=1.0
    )
