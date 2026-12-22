from types import SimpleNamespace

from app.catalog import estimate


def service(profile: str, pricing_model: str, base_price: int, unit: str) -> SimpleNamespace:
    return SimpleNamespace(
        id=1,
        profile_slug=profile,
        name="Тестовая услуга",
        unit=unit,
        base_price=base_price,
        pricing_model=pricing_model,
    )


def test_cleaning_estimate_uses_area():
    result = estimate(service("cleaning", "per_area", 130, "м²"), {"area": 60, "rooms": 2})

    assert result["total"] == 7800
    assert result["lines"][0]["quantity"] == 60


def test_water_estimate_counts_new_bottle_deposit_and_delivery():
    result = estimate(
        service("water", "per_item", 280, "бутыль"),
        {"quantity": 2, "returnedBottles": 1},
    )

    assert result["total"] == 960
    assert [line["title"] for line in result["lines"]] == [
        "Тестовая услуга",
        "Залог за новую бутыль",
        "Доставка",
    ]


def test_cargo_estimate_adds_distance_and_floor_charges():
    result = estimate(
        service("cargo", "per_tonne", 1250, "тонна"),
        {"tonnage": 2, "distanceKm": 15, "floors": 3},
    )

    assert result["total"] == 3425
    assert result["notes"]


def test_flat_service_does_not_multiply_by_quantity():
    result = estimate(service("windows", "flat", 1800, "кулер"), {"quantity": 7})

    assert result["quantity"] == 1
    assert result["total"] == 1800
