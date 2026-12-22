from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .catalog import DEMO_ADDRESSES, PROFILE_DEFINITIONS, SERVICE_SEEDS, estimate
from .database import Base, SessionLocal, engine
from .models import ActivityEvent, Customer, InventoryItem, Service, TeamMember, WorkOrder
from .security import new_tracking_token, token_digest


TEAM_SEEDS = {
    "cleaning": [
        ("Демо-диспетчер", "dispatcher", "Диспетчерская", "+7 (000) 010-01-01", None, 0),
        ("Демо-мастер 1", "worker", "Бригада «Лён»", "+7 (000) 010-01-02", "LADA Largus · демо", 38),
        ("Демо-мастер 2", "worker", "Бригада «Сосна»", "+7 (000) 010-01-03", "Renault Dokker · демо", 36),
    ],
    "water": [
        ("Демо-диспетчер", "dispatcher", "Диспетчерская", "+7 (000) 010-02-01", None, 0),
        ("Демо-водитель 1", "worker", "Маршрут № 1", "+7 (000) 010-02-02", "ГАЗель Next · демо", 32),
        ("Демо-водитель 2", "worker", "Маршрут № 2", "+7 (000) 010-02-03", "LADA Largus · демо", 32),
    ],
    "windows": [
        ("Демо-диспетчер", "dispatcher", "Диспетчерская", "+7 (000) 010-03-01", None, 0),
        ("Демо-мастер 1", "worker", "Монтажная бригада", "+7 (000) 010-03-02", "УАЗ Профи · демо", 40),
        ("Демо-мастер 2", "worker", "Сервисная бригада", "+7 (000) 010-03-03", "LADA Largus · демо", 38),
    ],
    "cargo": [
        ("Демо-диспетчер", "dispatcher", "Диспетчерская", "+7 (000) 010-04-01", None, 0),
        ("Демо-водитель 1", "worker", "Бригада «Иртыш»", "+7 (000) 010-04-02", "ГАЗель Next · демо", 30),
        ("Демо-водитель 2", "worker", "Бригада «Север»", "+7 (000) 010-04-03", "КАМАЗ · демо", 28),
    ],
}

INVENTORY_SEEDS = {
    "cleaning": [
        ("Концентрат для пола", "Химия", "л", 34, 12, "Склад · полка A2"),
        ("Салфетки микрофибра", "Расходники", "шт.", 86, 30, "Склад · полка B1"),
        ("Перчатки нитриловые", "Расходники", "пара", 24, 20, "Склад · полка B2"),
    ],
    "water": [
        ("Вода 19 л", "Продукция", "бутыль", 142, 50, "Склад · зона 1"),
        ("Обменная тара", "Тара", "бутыль", 96, 30, "Склад · зона 2"),
        ("Одноразовые стаканы", "Расходники", "упак.", 18, 8, "Склад · полка C1"),
    ],
    "windows": [
        ("Уплотнитель EPDM", "Комплектующие", "м", 145, 40, "Склад · стеллаж A"),
        ("Ручка оконная", "Фурнитура", "шт.", 26, 8, "Склад · стеллаж B"),
        ("Москитная сетка", "Материалы", "м²", 21, 10, "Склад · стеллаж C"),
    ],
    "cargo": [
        ("Сухая смесь М300", "Стройматериалы", "мешок", 120, 35, "Склад · ячейка A1"),
        ("Гипсокартон 12,5 мм", "Листовые материалы", "лист", 46, 15, "Склад · ячейка B2"),
        ("Паллеты обменные", "Тара", "шт.", 14, 8, "Склад · площадка 1"),
    ],
}

CUSTOMER_NAMES = [
    ("Демо-клиент 01", "+7 (000) 020-10-11"),
    ("Демо-клиент 02", "+7 (000) 020-10-12"),
    ("Демо-клиент 03", "+7 (000) 020-10-13"),
    ("Демо-клиент 04", "+7 (000) 020-10-14"),
]


def seed_demo(db: Session) -> None:
    now = datetime.now(timezone.utc)
    for profile in PROFILE_DEFINITIONS:
        slug = profile["slug"]
        if db.scalar(select(Service.id).where(Service.profile_slug == slug).limit(1)) is None:
            for item in SERVICE_SEEDS:
                if item["profile_slug"] == slug:
                    db.add(Service(profile_slug=slug, **{key: value for key, value in item.items() if key != "profile_slug"}))
        if db.scalar(select(TeamMember.id).where(TeamMember.profile_slug == slug).limit(1)) is None:
            for name, role, team_name, phone, vehicle, payroll_percent in TEAM_SEEDS[slug]:
                db.add(
                    TeamMember(
                        profile_slug=slug,
                        name=name,
                        role=role,
                        team_name=team_name,
                        phone=phone,
                        vehicle=vehicle,
                        payroll_percent=payroll_percent,
                        active=True,
                    )
                )
        if db.scalar(select(InventoryItem.id).where(InventoryItem.profile_slug == slug).limit(1)) is None:
            for name, category, unit, quantity, minimum, location in INVENTORY_SEEDS[slug]:
                db.add(
                    InventoryItem(
                        profile_slug=slug,
                        name=name,
                        category=category,
                        unit=unit,
                        quantity=quantity,
                        minimum=minimum,
                        reserved=0,
                        location=location,
                    )
                )
    db.flush()

    if db.scalar(select(WorkOrder.id).limit(1)) is not None:
        db.commit()
        return

    for profile_index, profile in enumerate(PROFILE_DEFINITIONS):
        slug = profile["slug"]
        services = db.scalars(select(Service).where(Service.profile_slug == slug).order_by(Service.id)).all()
        workers = db.scalars(
            select(TeamMember)
            .where(TeamMember.profile_slug == slug, TeamMember.role == "worker", TeamMember.active.is_(True))
            .order_by(TeamMember.id)
        ).all()
        addresses = DEMO_ADDRESSES
        customers: list[Customer] = []
        for index, (name, phone) in enumerate(CUSTOMER_NAMES):
            district = list(addresses)[(index + profile_index) % len(addresses)]
            customer = Customer(
                profile_slug=slug,
                name=name,
                phone=phone[:-2] + f"{profile_index}{index}",
                district=district,
                address=f"г. Омск, {addresses[district][index % len(addresses[district])]}",
                outstanding_bottles=2 if slug == "water" and index == 1 else 0,
            )
            db.add(customer)
            customers.append(customer)
        db.flush()

        statuses = ["on_way", "confirmed", "completed", "new"]
        for index, customer in enumerate(customers):
            service = services[index % len(services)]
            parameters = _sample_parameters(slug, index)
            pricing = estimate(service, parameters)
            scheduled = now + timedelta(hours=index * 2 - 1)
            order = WorkOrder(
                order_number=f"OMS-{now:%y%m}-{profile_index + 1}{index + 1:03d}",
                profile_slug=slug,
                customer_id=customer.id,
                service_id=service.id,
                team_member_id=workers[index % len(workers)].id if workers and index != 3 else None,
                status=statuses[index],
                scheduled_at=scheduled,
                district=customer.district,
                address=customer.address,
                total=pricing["total"],
                quantity=pricing["quantity"],
                unit=service.unit,
                parameters=parameters,
                line_items=pricing["lines"],
                payment_status="cash_received" if statuses[index] == "completed" else "unpaid",
                payment_method="cash" if statuses[index] == "completed" else None,
                tracking_token_hash=token_digest(new_tracking_token()),
                comment="Демонстрационная запись — замените данные на реальные при настройке системы.",
                created_at=now - timedelta(days=2 + index * 5),
                updated_at=now - timedelta(minutes=15 * (index + 1)),
            )
            db.add(order)
        db.add(
            ActivityEvent(
                profile_slug=slug,
                action="Данные загружены",
                details=f"Для профиля «{profile['name']}» добавлены примеры заказов, команды и склада.",
                actor="Система",
                created_at=now - timedelta(days=2),
            )
        )
    db.commit()


def _sample_parameters(profile_slug: str, index: int) -> dict[str, float]:
    if profile_slug == "cleaning":
        return {"area": float(42 + index * 12), "rooms": float(2 + index % 3), "quantity": 1.0}
    if profile_slug == "water":
        return {"quantity": float(2 + index), "bottles": float(2 + index), "returnedBottles": float(index % 3)}
    if profile_slug == "windows":
        return {"windows": float(1 + index), "floors": float(2 + index), "quantity": 1.0}
    return {"tonnage": float(0.5 + index * 0.5), "distanceKm": float(6 + index * 4), "floors": float(index % 4)}


def initialize_database() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_demo(db)


if __name__ == "__main__":
    initialize_database()
