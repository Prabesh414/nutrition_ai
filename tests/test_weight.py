"""Tests for weight progress tracking endpoints."""


def test_weight_log_upsert_history_and_profile_sync(client, register_user):
    headers, _ = register_user()

    client.put(
        "/api/v1/profile",
        json={
            "age": 28,
            "gender": "Male",
            "height": 175.0,
            "weight": 80.0,
            "activity_level": "Moderately Active",
            "fitness_goal": "Lose Weight",
            "dietary_preference": "None",
        },
        headers=headers,
    )

    r1 = client.post(
        "/api/v1/weight",
        json={"weight_kg": 80.0, "log_date": "2026-12-01", "note": "Baseline"},
        headers=headers,
    )
    assert r1.status_code == 201
    assert r1.json()["weight_kg"] == 80.0

    # Same-day check-in updates existing entry rather than duplicating.
    r1_update = client.post(
        "/api/v1/weight",
        json={"weight_kg": 79.6, "log_date": "2026-12-01", "note": "Morning"},
        headers=headers,
    )
    assert r1_update.status_code == 201
    assert r1_update.json()["id"] == r1.json()["id"]

    r2 = client.post(
        "/api/v1/weight",
        json={"weight_kg": 78.4, "log_date": "2026-12-10"},
        headers=headers,
    )
    assert r2.status_code == 201

    history = client.get("/api/v1/weight/history?days=30&end_date=2026-12-10", headers=headers)
    assert history.status_code == 200
    body = history.json()
    assert len(body["entries"]) == 2
    assert body["start_weight_kg"] == 79.6
    assert body["current_weight_kg"] == 78.4
    assert body["change_kg"] == -1.2

    # Latest weight check-in synced profile.weight and recomputed BMI.
    profile = client.get("/api/v1/profile", headers=headers).json()
    assert profile["weight"] == 78.4
    assert profile["bmi"] == round(78.4 / (1.75 ** 2), 1)


def test_weight_delete_ownership(client, register_user):
    headers_a, _ = register_user(email="weight_a@example.com")
    headers_b, _ = register_user(email="weight_b@example.com")

    created = client.post(
        "/api/v1/weight",
        json={"weight_kg": 70.0, "log_date": "2026-12-10"},
        headers=headers_a,
    ).json()

    # Another user gets 404, not 403.
    forbidden = client.delete(f"/api/v1/weight/{created['id']}", headers=headers_b)
    assert forbidden.status_code == 404

    deleted = client.delete(f"/api/v1/weight/{created['id']}", headers=headers_a)
    assert deleted.status_code == 204
