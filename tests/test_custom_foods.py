"""Tests for personal custom food creation, scoped search, and deletion."""


def test_custom_food_create_search_and_isolation(client, register_user):
    headers_a, _ = register_user(email="chef_a@example.com")
    headers_b, _ = register_user(email="chef_b@example.com")

    created = client.post(
        "/api/v1/foods/custom",
        json={
            "name": "Gundruk Ko Jhol",
            "serving_size": "1 bowl (250ml)",
            "region": "South Asian",
            "calories": 145.0,
            "protein": 6.5,
            "carbohydrates": 18.0,
            "fat": 4.2,
            "fiber": 5.0,
            "is_vegetarian": True,
            "is_vegan": True,
        },
        headers=headers_a,
    )
    assert created.status_code == 201, created.text
    food = created.json()
    assert food["name"] == "Gundruk Ko Jhol"
    assert food["is_custom"] is True
    assert food["is_vegan"] is True

    # Owner sees it in search and /foods/custom.
    owner_search = client.get("/api/v1/foods?query=gundruk", headers=headers_a).json()
    assert any(item["id"] == food["id"] and item["is_custom"] is True for item in owner_search)

    custom_list = client.get("/api/v1/foods/custom", headers=headers_a).json()
    assert [item["id"] for item in custom_list] == [food["id"]]

    # Another user and anonymous searchers do not see user A's private dish.
    other_search = client.get("/api/v1/foods?query=gundruk", headers=headers_b).json()
    assert all(item["id"] != food["id"] for item in other_search)
    anon_search = client.get("/api/v1/foods?query=gundruk").json()
    assert all(item["id"] != food["id"] for item in anon_search)

    # Another user gets 404 when attempting to delete it.
    forbidden = client.delete(f"/api/v1/foods/custom/{food['id']}", headers=headers_b)
    assert forbidden.status_code == 404

    deleted = client.delete(f"/api/v1/foods/custom/{food['id']}", headers=headers_a)
    assert deleted.status_code == 204
    assert client.get("/api/v1/foods/custom", headers=headers_a).json() == []
