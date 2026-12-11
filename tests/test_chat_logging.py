"""Tests for AI Coach natural-language meal logging into the dashboard."""


def test_coach_logs_shared_food_from_database(client, register_user):
    headers, _ = register_user()

    res = client.post(
        "/api/v1/chat",
        json={"message": "I had 2 boiled eggs for breakfast", "log_date": "2026-12-11"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert len(body["logged_meals"]) == 1
    logged = body["logged_meals"][0]
    assert logged["meal_type"] == "Breakfast"
    assert logged["quantity"] == 2.0
    assert logged["calories"] > 0

    # Confirm it actually persisted into the dashboard meal log for that day.
    summary = client.get("/api/v1/meals/summary?log_date=2026-12-11", headers=headers)
    assert summary.status_code == 200
    assert len(summary.json()["meals"]) == 1
    assert summary.json()["meals"][0]["id"] == logged["id"]


def test_coach_does_not_log_on_questions(client, register_user):
    headers, _ = register_user()

    res = client.post(
        "/api/v1/chat",
        json={"message": "What should I eat for breakfast?", "log_date": "2026-12-11"},
        headers=headers,
    )
    assert res.status_code == 200
    assert res.json()["logged_meals"] == []
    summary = client.get("/api/v1/meals/summary?log_date=2026-12-11", headers=headers).json()
    assert summary["meals"] == []
