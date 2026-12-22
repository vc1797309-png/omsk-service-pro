from __future__ import annotations

import shutil


def test_public_profiles_and_server_estimate(client):
    session = client.get("/api/omskservice/auth/session")
    assert session.status_code == 200
    assert session.json()["authenticated"] is False

    profiles_response = client.get("/api/omskservice/public/profiles")

    assert profiles_response.status_code == 200
    profiles = profiles_response.json()
    assert {profile["slug"] for profile in profiles} == {"cleaning", "water", "windows", "cargo"}

    cleaning = next(profile for profile in profiles if profile["slug"] == "cleaning")
    service = next(service for service in cleaning["services"] if service["pricingModel"] == "per_area")
    result = client.post(
        "/api/omskservice/public/calculate",
        json={
            "profileSlug": "cleaning",
            "serviceId": service["id"],
            "parameters": {"area": 42, "rooms": 2},
        },
    )

    assert result.status_code == 200
    assert result.json()["total"] == 42 * service["basePrice"]


def test_demo_quick_login_for_each_role(client):
    for role in ("admin", "dispatcher", "worker"):
        response = client.post("/api/omskservice/auth/demo-login", json={"role": role})
        assert response.status_code == 200
        assert response.json()["user"]["role"] == role
        client.post("/api/omskservice/auth/logout")


def test_demo_quick_login_is_disabled_with_demo_flag(client, monkeypatch):
    from app import security

    monkeypatch.setattr(security, "DEMO_ENABLED", False)
    response = client.post("/api/omskservice/auth/demo-login", json={"role": "admin"})
    assert response.status_code == 403


def test_industry_calculators_include_profile_specific_options(client):
    profiles = client.get("/api/omskservice/public/profiles").json()
    by_slug = {profile["slug"]: profile for profile in profiles}

    cleaning_service = next(
        service for service in by_slug["cleaning"]["services"] if service["pricingModel"] == "per_area"
    )
    cleaning_keys = {field["key"] for field in cleaning_service["calculatorFields"]}
    assert {"area", "rooms", "bathrooms", "windows", "sofa"} <= cleaning_keys
    cleaning_result = client.post(
        "/api/omskservice/public/calculate",
        json={
            "profileSlug": "cleaning",
            "serviceId": cleaning_service["id"],
            "parameters": {"area": 42, "rooms": 4, "bathrooms": 2, "windows": 2, "sofa": 1},
        },
    ).json()
    assert {line["title"] for line in cleaning_result["lines"]} >= {
        "Дополнительные комнаты",
        "Дополнительные санузлы",
        "Мытьё окон",
        "Химчистка дивана",
    }

    water_service = by_slug["water"]["services"][0]
    water_result = client.post(
        "/api/omskservice/public/calculate",
        json={
            "profileSlug": "water",
            "serviceId": water_service["id"],
            "parameters": {"quantity": 3, "returnedBottles": 1},
        },
    ).json()
    deposit = next(line for line in water_result["lines"] if line["title"] == "Залог за новую бутыль")
    assert deposit["quantity"] == 2

    window_service = next(
        service for service in by_slug["windows"]["services"] if service["pricingModel"] in {"per_window", "per_item"}
    )
    assert "urgent" in {field["key"] for field in window_service["calculatorFields"]}
    urgent_result = client.post(
        "/api/omskservice/public/calculate",
        json={
            "profileSlug": "windows",
            "serviceId": window_service["id"],
            "parameters": {"windows": 2, "quantity": 2, "urgent": 1},
        },
    ).json()
    assert any(line["title"] == "Срочный выезд" for line in urgent_result["lines"])

    cargo_service = next(service for service in by_slug["cargo"]["services"] if service["pricingModel"] == "per_tonne")
    cargo_result = client.post(
        "/api/omskservice/public/calculate",
        json={
            "profileSlug": "cargo",
            "serviceId": cargo_service["id"],
            "parameters": {"tonnage": 2, "distanceKm": 10, "volume": 12},
        },
    ).json()
    volume = next(line for line in cargo_result["lines"] if line["title"] == "Объёмный груз")
    assert volume["total"] == 3600


def test_public_booking_returns_private_tracking_link(client):
    profiles = client.get("/api/omskservice/public/profiles").json()
    water = next(profile for profile in profiles if profile["slug"] == "water")
    service = water["services"][0]
    response = client.post(
        "/api/omskservice/public/bookings",
        json={
            "profileSlug": "water",
            "customerName": "Демо-клиент тест",
            "customerPhone": "+7 (000) 000-00-98",
            "district": "Центральный округ",
            "address": "г. Омск, ул. Ленина, 25",
            "serviceId": service["id"],
            "parameters": {"quantity": 2, "bottles": 2, "returnedBottles": 2},
            "comment": "Тестовая заявка",
        },
    )

    assert response.status_code == 201
    receipt = response.json()
    tracked = client.get(f"/api/omskservice/public/orders/{receipt['trackerToken']}")
    assert tracked.status_code == 200
    assert tracked.json()["orderNumber"] == receipt["orderNumber"]
    assert tracked.json()["status"] == "new"


def test_authenticated_order_photos_and_all_pdf_templates(client):
    login = client.post(
        "/api/omskservice/auth/login",
        json={"role": "admin", "password": "DemoOmsk2026!"},
    )
    assert login.status_code == 200

    profiles = client.get("/api/omskservice/profiles").json()
    cleaning = next(profile for profile in profiles if profile["slug"] == "cleaning")
    service = cleaning["services"][0]
    demo_roles = client.get("/api/omskservice/auth/demo-info").json()["roles"]
    assert {role["email"] for role in demo_roles} == {
        "admin@omskservice.ru",
        "dispatcher@omskservice.ru",
        "master@omskservice.ru",
    }

    analytics = client.get("/api/omskservice/analytics?profileSlug=all&period=week")
    assert analytics.status_code == 200
    assert analytics.json()["profileSlug"] == "all"
    assert {item["industry"] for item in analytics.json()["profileBreakdown"]} == {
        "cleaning",
        "water",
        "windows",
        "cargo",
    }

    price_update = client.patch(
        f"/api/omskservice/services/{service['id']}",
        json={"basePrice": service["basePrice"] + 10, "active": True},
    )
    assert price_update.status_code == 200
    assert price_update.json()["basePrice"] == service["basePrice"] + 10

    route_pdf = client.get("/api/omskservice/routes/today.pdf?profileSlug=cleaning")
    assert route_pdf.status_code == 200
    assert route_pdf.content.startswith(b"%PDF")

    order_response = client.post(
        "/api/omskservice/orders",
        json={
            "profileSlug": "cleaning",
            "customerName": "Демо-заказ проверки",
            "customerPhone": "+7 (000) 000-00-97",
            "district": "Советский округ",
            "address": "г. Омск, просп. Мира, 42",
            "serviceId": service["id"],
            "parameters": {"area": 50, "rooms": 2},
            "comment": "Заказ создан тестом.",
        },
    )
    assert order_response.status_code == 201
    order_id = order_response.json()["id"]

    checklist = client.get(f"/api/omskservice/orders/{order_id}/checklist")
    assert checklist.status_code == 200
    assert len(checklist.json()) == 4
    first_item = checklist.json()[0]
    checklist_update = client.put(
        f"/api/omskservice/orders/{order_id}/checklist",
        json={"items": [{"key": first_item["key"], "completed": True}]},
    )
    assert checklist_update.status_code == 200
    assert checklist_update.json()[0]["completed"] is True
    assert checklist_update.json()[0]["completedBy"] == "Демо-администратор"

    invalid_photo = client.post(
        f"/api/omskservice/orders/{order_id}/photos",
        data={"category": "before"},
        files={"file": ("spoofed.png", b"not really an image", "image/png")},
    )
    assert invalid_photo.status_code == 400

    photo_response = client.post(
        f"/api/omskservice/orders/{order_id}/photos",
        data={"category": "before"},
        files={"file": ("before.png", b"\x89PNG\r\n\x1a\n" + b"test-image", "image/png")},
    )
    assert photo_response.status_code == 201
    photo = photo_response.json()
    assert photo["url"].startswith("/api/omskservice/uploads/")
    image_response = client.get(photo["url"])
    assert image_response.status_code == 200
    assert image_response.content.startswith(b"\x89PNG")

    for document in ("route-sheet", "work-act", "warranty", "waybill"):
        response = client.get(f"/api/omskservice/orders/{order_id}/{document}.pdf")
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/pdf")
        assert response.content.startswith(b"%PDF")

    team = client.get("/api/omskservice/team?profileSlug=cleaning").json()
    assigned_worker = next(member for member in team if member["role"] == "worker")
    assignment = client.patch(
        f"/api/omskservice/orders/{order_id}",
        json={"teamId": assigned_worker["id"]},
    )
    assert assignment.status_code == 200

    client.post("/api/omskservice/auth/logout")
    worker_login = client.post(
        "/api/omskservice/auth/login",
        json={"role": "worker", "password": "DemoOmsk2026!"},
    )
    assert worker_login.status_code == 200
    payment_update = client.patch(
        f"/api/omskservice/orders/{order_id}/payment",
        json={"method": "cash"},
    )
    assert payment_update.status_code == 200
    assert payment_update.json()["paymentStatus"] == "cash_received"
    for restricted_path in ("dashboard", "activities", "inventory", "retention", "analytics"):
        restricted = client.get(f"/api/omskservice/{restricted_path}?profileSlug=cleaning")
        assert restricted.status_code == 403
    forbidden_price_edit = client.patch(
        f"/api/omskservice/services/{service['id']}",
        json={"basePrice": service["basePrice"], "active": True},
    )
    assert forbidden_price_edit.status_code == 403

    shutil.rmtree("/tmp/osp-test-uploads", ignore_errors=True)
