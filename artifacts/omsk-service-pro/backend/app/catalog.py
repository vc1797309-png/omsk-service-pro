from __future__ import annotations

import os
from typing import Any

from sqlalchemy.orm import Session

from .models import Service


PROFILE_DEFINITIONS: list[dict[str, Any]] = [
    {
        "slug": "cleaning",
        "name": "Чистый дом",
        "industry": "cleaning",
        "subtitle": "Уборка квартир и небольших офисов в Омске",
        "phone": "+7 (000) 000-00-01",
        "city": "Омск",
        "heroImage": "images/hero-cleaning.webp",
        "color": "#356B55",
        "accentColor": "#E5A25D",
        "address": "Омск и ближайшие районы",
    },
    {
        "slug": "water",
        "name": "Вода рядом",
        "industry": "water",
        "subtitle": "Доставка питьевой воды и обслуживание кулеров",
        "phone": "+7 (000) 000-00-02",
        "city": "Омск",
        "heroImage": "images/hero-water.webp",
        "color": "#27647A",
        "accentColor": "#65B8B4",
        "address": "Омск и ближайшие районы",
    },
    {
        "slug": "windows",
        "name": "Мастер окон",
        "industry": "windows",
        "subtitle": "Ремонт окон и обслуживание климатической техники",
        "phone": "+7 (000) 000-00-03",
        "city": "Омск",
        "heroImage": "images/hero-windows.webp",
        "color": "#45586A",
        "accentColor": "#D78860",
        "address": "Омск и ближайшие районы",
    },
    {
        "slug": "cargo",
        "name": "Снабжение 55",
        "industry": "cargo",
        "subtitle": "Доставка стройматериалов и городские перевозки",
        "phone": "+7 (000) 000-00-04",
        "city": "Омск",
        "heroImage": "images/hero-cargo.webp",
        "color": "#775139",
        "accentColor": "#D1A152",
        "address": "Омск и ближайшие районы",
    },
]

SERVICE_SEEDS: list[dict[str, Any]] = [
    {"profile_slug": "cleaning", "name": "Поддерживающая уборка", "category": "Уборка", "description": "Регулярная уборка квартиры с безопасными средствами.", "unit": "м²", "base_price": 130, "pricing_model": "per_area"},
    {"profile_slug": "cleaning", "name": "Генеральная уборка", "category": "Уборка", "description": "Глубокая уборка кухни, санузла и жилых комнат.", "unit": "м²", "base_price": 220, "pricing_model": "per_area"},
    {"profile_slug": "cleaning", "name": "Мытьё окон", "category": "Окна", "description": "Стекло и рамы с обеих сторон, если доступ безопасен.", "unit": "окно", "base_price": 650, "pricing_model": "per_window"},
    {"profile_slug": "water", "name": "Вода, бутыль 19 л", "category": "Вода", "description": "Доставка питьевой воды в обменную тару.", "unit": "бутыль", "base_price": 280, "pricing_model": "per_item"},
    {"profile_slug": "water", "name": "Комплект из двух бутылей", "category": "Вода", "description": "Две бутыли по 19 литров с доставкой по Омску.", "unit": "комплект", "base_price": 520, "pricing_model": "per_item"},
    {"profile_slug": "water", "name": "Обслуживание кулера", "category": "Оборудование", "description": "Санитарная обработка и проверка кулера.", "unit": "кулер", "base_price": 1800, "pricing_model": "flat"},
    {"profile_slug": "windows", "name": "Регулировка створки", "category": "Ремонт окон", "description": "Диагностика фурнитуры и сезонная регулировка.", "unit": "створка", "base_price": 900, "pricing_model": "per_window"},
    {"profile_slug": "windows", "name": "Москитная сетка", "category": "Комплектующие", "description": "Замер, изготовление и установка стандартной сетки.", "unit": "окно", "base_price": 1700, "pricing_model": "per_window"},
    {"profile_slug": "windows", "name": "Обслуживание кондиционера", "category": "Климат", "description": "Проверка, чистка фильтров и профилактика.", "unit": "кондиционер", "base_price": 3800, "pricing_model": "per_item"},
    {"profile_slug": "cargo", "name": "Перевозка стройматериалов", "category": "Перевозка", "description": "Доставка по городу с расчётом по массе груза.", "unit": "тонна", "base_price": 1250, "pricing_model": "per_tonne"},
    {"profile_slug": "cargo", "name": "Доставка манипулятором", "category": "Спецтехника", "description": "Подача машины и перевозка крупного груза.", "unit": "тонна", "base_price": 2400, "pricing_model": "per_tonne"},
    {"profile_slug": "cargo", "name": "Подъём материалов", "category": "Погрузка", "description": "Ручной подъём упакованных материалов на этаж.", "unit": "этаж", "base_price": 350, "pricing_model": "flat"},
]

CALCULATOR_FIELDS: dict[str, list[dict[str, object]]] = {
    "per_area": [
        {"key": "area", "label": "Площадь", "unit": "м²", "min": 15, "max": 400, "step": 5, "defaultValue": 50},
        {"key": "rooms", "label": "Комнаты", "unit": "шт.", "min": 1, "max": 12, "step": 1, "defaultValue": 2},
    ],
    "per_window": [
        {"key": "windows", "label": "Окна или створки", "unit": "шт.", "min": 1, "max": 30, "step": 1, "defaultValue": 2},
        {"key": "floors", "label": "Этаж", "unit": "эт.", "min": 1, "max": 30, "step": 1, "defaultValue": 3},
    ],
    "per_item": [{"key": "quantity", "label": "Количество", "unit": "шт.", "min": 1, "max": 100, "step": 1, "defaultValue": 2}],
    "per_tonne": [
        {"key": "tonnage", "label": "Масса груза", "unit": "т", "min": 0.1, "max": 30, "step": 0.1, "defaultValue": 1},
        {"key": "distanceKm", "label": "Расстояние по городу", "unit": "км", "min": 1, "max": 150, "step": 1, "defaultValue": 10},
        {"key": "floors", "label": "Этаж без лифта", "unit": "эт.", "min": 0, "max": 40, "step": 1, "defaultValue": 1},
    ],
    "flat": [{"key": "quantity", "label": "Количество", "unit": "шт.", "min": 1, "max": 20, "step": 1, "defaultValue": 1}],
}

DISTRICTS: dict[str, tuple[float, float]] = {
    "Центральный округ": (54.9893, 73.3686),
    "Кировский округ": (54.9765, 73.2827),
    "Советский округ": (55.0164, 73.3353),
    "Октябрьский округ": (54.9422, 73.4254),
    "Ленинский округ": (54.8976, 73.3901),
}

DEMO_ADDRESSES: dict[str, list[str]] = {
    "Центральный округ": ["ул. Ленина, 24", "ул. Красный Путь, 18", "Иртышская набережная, 12"],
    "Кировский округ": ["ул. 70 лет Октября, 12", "ул. Перелёта, 8", "просп. Комарова, 6"],
    "Советский округ": ["просп. Мира, 42", "ул. Андрианова, 16", "посёлок Нефтяников, ул. Нефтезаводская, 28"],
    "Октябрьский округ": ["ул. Богдана Хмельницкого, 214", "Амурский посёлок, ул. 6-я Северная, 5", "ул. Масленникова, 23"],
    "Ленинский округ": ["Левый берег, ул. 70 лет Октября, 12", "ул. Серова, 19", "ул. 10 лет Октября, 145"],
}


def calculator_fields(pricing_model: str, profile_slug: str = "") -> list[dict[str, object]]:
    fields = [dict(field) for field in CALCULATOR_FIELDS.get(pricing_model, CALCULATOR_FIELDS["per_item"])]
    if profile_slug == "cleaning" and pricing_model == "per_area":
        fields.extend(
            [
                {"key": "bathrooms", "label": "Санузлы", "unit": "шт.", "min": 1, "max": 5, "step": 1, "defaultValue": 1},
                {"key": "windows", "label": "Окна", "unit": "шт.", "min": 0, "max": 20, "step": 1, "defaultValue": 0},
                {"key": "sofa", "label": "Химчистка дивана", "unit": "шт.", "min": 0, "max": 2, "step": 1, "defaultValue": 0},
            ]
        )
    if profile_slug == "water" and pricing_model == "per_item":
        fields.append(
            {"key": "returnedBottles", "label": "Пустые бутыли на обмен", "unit": "шт.", "min": 0, "max": 100, "step": 1, "defaultValue": 2}
        )
    if profile_slug == "windows" and pricing_model in {"per_window", "per_item"}:
        fields.append(
            {"key": "urgent", "label": "Срочный выезд", "unit": "0 — обычный · 1 — срочный", "min": 0, "max": 1, "step": 1, "defaultValue": 0}
        )
    if profile_slug == "cargo" and pricing_model == "per_tonne":
        fields.append(
            {"key": "volume", "label": "Объём груза", "unit": "м³ (если известен)", "min": 0, "max": 100, "step": 1, "defaultValue": 0}
        )
    return fields


def get_profile_definition(slug: str) -> dict[str, Any] | None:
    return next((profile for profile in PROFILE_DEFINITIONS if profile["slug"] == slug), None)


def public_profiles(db: Session) -> list[dict[str, Any]]:
    services = db.query(Service).filter(Service.active.is_(True)).order_by(Service.id).all()
    by_profile: dict[str, list[dict[str, Any]]] = {}
    for service in services:
        by_profile.setdefault(service.profile_slug, []).append(serialize_service(service))
    result = []
    for profile in PROFILE_DEFINITIONS:
        result.append(
            {
                **profile,
                "telegramAvailable": bool(os.environ.get("TELEGRAM_BOT_TOKEN") and os.environ.get("TELEGRAM_CHAT_ID")),
                "services": by_profile.get(profile["slug"], []),
            }
        )
    return result


def serialize_service(service: Service) -> dict[str, Any]:
    return {
        "id": service.id,
        "profileSlug": service.profile_slug,
        "name": service.name,
        "category": service.category,
        "description": service.description,
        "unit": service.unit,
        "basePrice": service.base_price,
        "pricingModel": service.pricing_model,
        "calculatorFields": service.calculator_fields or calculator_fields(service.pricing_model, service.profile_slug),
    }


def estimate(service: Service, parameters: dict[str, Any]) -> dict[str, Any]:
    fields = parameters or {}
    quantity = 1.0
    if service.pricing_model == "per_area":
        quantity = max(0.0, float(fields.get("area") or 0))
    elif service.pricing_model == "per_window":
        quantity = max(0.0, float(fields.get("windows") or fields.get("quantity") or 1))
    elif service.pricing_model == "per_tonne":
        quantity = max(0.0, float(fields.get("tonnage") or 0))
    elif service.pricing_model == "per_item":
        quantity = max(0.0, float(fields.get("bottles") or fields.get("quantity") or 1))
    elif service.pricing_model == "flat":
        quantity = 1.0

    lines: list[dict[str, Any]] = [
        {
            "title": service.name,
            "quantity": quantity,
            "unit": service.unit,
            "unitPrice": service.base_price,
            "total": round(quantity * service.base_price),
        }
    ]
    notes: list[str] = []
    if service.profile_slug == "water" and service.pricing_model == "per_item":
        returned = min(quantity, max(0.0, float(fields.get("returnedBottles") or 0)))
        deposit_units = max(0.0, quantity - returned)
        if deposit_units:
            lines.append(
                {
                    "title": "Залог за новую бутыль",
                    "quantity": deposit_units,
                    "unit": "бутыль",
                    "unitPrice": 150,
                    "total": round(deposit_units * 150),
                }
            )
            notes.append("Залог включён только за бутыли, которые не сданы на обмен.")
        if sum(line["total"] for line in lines) < 1200:
            lines.append(
                {
                    "title": "Доставка",
                    "quantity": 1,
                    "unit": "заказ",
                    "unitPrice": 250,
                    "total": 250,
                }
            )
            notes.append("При сумме заказа от 1 200 ₽ доставка бесплатна.")
    if service.profile_slug == "cleaning" and service.pricing_model == "per_area":
        extra_rooms = max(0.0, float(fields.get("rooms") or 0) - 2)
        if extra_rooms:
            lines.append({"title": "Дополнительные комнаты", "quantity": extra_rooms, "unit": "комн.", "unitPrice": 250, "total": round(extra_rooms * 250)})
        extra_bathrooms = max(0.0, float(fields.get("bathrooms") or 1) - 1)
        if extra_bathrooms:
            lines.append({"title": "Дополнительные санузлы", "quantity": extra_bathrooms, "unit": "шт.", "unitPrice": 350, "total": round(extra_bathrooms * 350)})
        windows = max(0.0, float(fields.get("windows") or 0))
        if windows:
            lines.append({"title": "Мытьё окон", "quantity": windows, "unit": "окно", "unitPrice": 250, "total": round(windows * 250)})
        sofas = max(0.0, float(fields.get("sofa") or 0))
        if sofas:
            lines.append({"title": "Химчистка дивана", "quantity": sofas, "unit": "диван", "unitPrice": 1800, "total": round(sofas * 1800)})
        if extra_rooms or extra_bathrooms or windows or sofas:
            notes.append("Дополнительные работы указаны отдельными строками предварительной сметы.")
    if service.profile_slug == "windows" and float(fields.get("urgent") or 0) >= 1:
        lines.append({"title": "Срочный выезд", "quantity": 1, "unit": "заказ", "unitPrice": 1200, "total": 1200})
        notes.append("Срочный выезд включён в предварительную смету.")
    if service.profile_slug == "cargo" and service.pricing_model == "per_tonne":
        distance = max(0.0, float(fields.get("distanceKm") or 0))
        extra_distance = max(0.0, distance - 10)
        if extra_distance:
            lines.append(
                {
                    "title": "Подача за пределы базовой зоны",
                    "quantity": extra_distance,
                    "unit": "км",
                    "unitPrice": 45,
                    "total": round(extra_distance * 45),
                }
            )
        floors = max(0.0, float(fields.get("floors") or 0))
        if floors > 1:
            lines.append(
                {
                    "title": "Подъём на этаж",
                    "quantity": floors - 1,
                    "unit": "эт.",
                    "unitPrice": 350,
                    "total": round((floors - 1) * 350),
                }
            )
        volume = max(0.0, float(fields.get("volume") or 0))
        if volume:
            lines.append(
                {
                    "title": "Объёмный груз",
                    "quantity": volume,
                    "unit": "м³",
                    "unitPrice": 300,
                    "total": round(volume * 300),
                }
            )
        if distance > 10:
            notes.append("В стоимость включены первые 10 км; дальнейший путь рассчитан отдельно.")
    total = sum(int(line["total"]) for line in lines)
    return {
        "profileSlug": service.profile_slug,
        "serviceId": service.id,
        "lines": lines,
        "subtotal": total,
        "total": total,
        "notes": notes,
        "quantity": quantity,
    }


def status_label(status: str) -> str:
    return {
        "new": "Новая заявка",
        "confirmed": "Подтверждён",
        "assigned": "Назначен исполнитель",
        "on_way": "В пути",
        "in_progress": "В работе",
        "completed": "Завершён",
        "cancelled": "Отменён",
    }.get(status, status)
