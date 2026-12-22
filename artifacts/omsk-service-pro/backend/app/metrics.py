from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from typing import Any

from sqlalchemy.orm import Session

from .catalog import PROFILE_DEFINITIONS
from .models import ActivityEvent, Customer, InventoryItem, TeamMember, WorkOrder
from .services import activity_dict, default_worker, scoped_orders


PERIOD_DAYS = {"week": 7, "month": 30, "quarter": 90}


def _period_bounds(period: str) -> tuple[datetime, datetime, int]:
    days = PERIOD_DAYS.get(period, 30)
    end = datetime.now(timezone.utc)
    return end - timedelta(days=days), end, days


def _events(db: Session, profile_slug: str, limit: int = 8) -> list[dict[str, Any]]:
    events = (
        db.query(ActivityEvent)
        .filter(ActivityEvent.profile_slug == profile_slug)
        .order_by(ActivityEvent.created_at.desc())
        .limit(limit)
        .all()
    )
    return [activity_dict(event) for event in events]


def get_retention(db: Session, user: dict[str, Any], profile_slug: str) -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    customers = db.query(Customer).filter(Customer.profile_slug == profile_slug).order_by(Customer.name).all()
    worker = default_worker(db, profile_slug) if user.get("role") == "worker" else None
    results: list[dict[str, Any]] = []
    for customer in customers:
        orders = (
            db.query(WorkOrder)
            .filter(WorkOrder.customer_id == customer.id)
            .order_by(WorkOrder.created_at.desc())
            .all()
        )
        if worker:
            orders = [order for order in orders if order.team_member_id == worker.id]
        if not orders:
            continue
        latest = orders[0]
        days_since = max(0, (now - _as_utc(latest.created_at)).days)
        threshold = 14
        if days_since < threshold or latest.status == "cancelled":
            continue
        service_name = latest.service.name
        message = (
            f"Здравствуйте, {customer.name.split()[0]}! Пора пополнить запас воды. "
            "Подскажем удобное время доставки."
            if profile_slug == "water"
            else f"Здравствуйте, {customer.name.split()[0]}! Хотите повторить услугу «{service_name}»? "
            "Подберём удобное время."
        )
        digits = "".join(character for character in customer.phone if character.isdigit())
        results.append(
            {
                "id": customer.id,
                "customerId": customer.id,
                "customerName": customer.name,
                "phone": customer.phone,
                "serviceName": service_name,
                "lastOrderAt": latest.created_at.isoformat(),
                "daysSinceOrder": days_since,
                "reason": "Подходит время для повторного заказа" if profile_slug != "water" else "Запас воды мог закончиться",
                "message": message,
                "channelUrl": f"https://wa.me/{digits}?text={quote(message)}",
            }
        )
    return results


def get_dashboard(db: Session, user: dict[str, Any], profile_slug: str, period: str) -> dict[str, Any]:
    start, end, days = _period_bounds(period)
    current = scoped_orders(db, user, profile_slug).all()
    period_orders = [order for order in current if start <= _as_utc(order.created_at) <= end]
    previous_start = start - timedelta(days=days)
    previous_orders = [order for order in current if previous_start <= _as_utc(order.created_at) < start]
    completed = [order for order in period_orders if order.status == "completed"]
    revenue = sum(order.total for order in completed)
    previous_revenue = sum(order.total for order in previous_orders if order.status == "completed")
    revenue_change = _change(revenue, previous_revenue)
    order_change = _change(len(period_orders), len(previous_orders))
    active = sum(order.status not in {"completed", "cancelled"} for order in current)
    today = datetime.now(timezone.utc).date()
    completed_today = sum(
        order.status == "completed" and _as_utc(order.updated_at).date() == today for order in current
    )
    scheduled_completed = [order for order in completed if order.scheduled_at]
    on_time = sum(
        _as_utc(order.updated_at) <= _as_utc(order.scheduled_at) + timedelta(hours=2)
        for order in scheduled_completed
        if order.scheduled_at
    )
    inventory = db.query(InventoryItem).filter(InventoryItem.profile_slug == profile_slug).all()
    retention = get_retention(db, user, profile_slug)
    chart: list[dict[str, Any]] = []
    bucket_size = max(1, days // 7)
    for index in range(7):
        bucket_start = start + timedelta(days=index * bucket_size)
        bucket_end = end if index == 6 else start + timedelta(days=(index + 1) * bucket_size)
        rows = [order for order in period_orders if bucket_start <= _as_utc(order.created_at) < bucket_end]
        chart.append(
            {
                "label": (bucket_start + timedelta(hours=6)).strftime("%d.%m"),
                "revenue": sum(order.total for order in rows if order.status == "completed"),
                "orders": len(rows),
            }
        )
    return {
        "profileSlug": profile_slug,
        "period": period,
        "totalRevenue": revenue,
        "revenueChangePercent": revenue_change,
        "orderCount": len(period_orders),
        "orderChangePercent": order_change,
        "activeOrders": active,
        "completedToday": completed_today,
        "newLeads": sum(order.status == "new" for order in current),
        "averageCheck": round(revenue / len(completed)) if completed else 0,
        "conversionPercent": round(len(completed) / len(period_orders) * 100, 1) if period_orders else 0,
        "onTimePercent": round(on_time / len(scheduled_completed) * 100, 1) if scheduled_completed else 0,
        "lowStockCount": sum(item.quantity <= item.minimum for item in inventory),
        "followUpCount": len(retention),
        "chart": chart,
        "recentActivities": _events(db, profile_slug),
    }


def get_analytics(db: Session, user: dict[str, Any], profile_slug: str, period: str) -> dict[str, Any]:
    start, end, _ = _period_bounds(period)
    all_orders = (
        db.query(WorkOrder).all()
        if profile_slug == "all" and user.get("role") == "admin"
        else scoped_orders(db, user, profile_slug).all()
    )
    orders = [order for order in all_orders if start <= _as_utc(order.created_at) <= end]
    completed = [order for order in orders if order.status == "completed"]
    revenue = sum(order.total for order in completed)
    employee_query = db.query(TeamMember).filter(TeamMember.role == "worker")
    if profile_slug != "all":
        employee_query = employee_query.filter(TeamMember.profile_slug == profile_slug)
    employees = employee_query.order_by(TeamMember.name).all()
    payroll = []
    for employee in employees:
        employee_orders = [
            order
            for order in completed
            if order.team_member_id == employee.id
        ]
        employee_revenue = sum(order.total for order in employee_orders)
        payroll.append(
            {
                "employeeName": employee.name,
                "teamName": employee.team_name,
                "completedOrders": len(employee_orders),
                "revenue": employee_revenue,
                "payrollPercent": employee.payroll_percent,
                "payout": round(employee_revenue * employee.payroll_percent / 100),
            }
        )
    districts: dict[str, dict[str, Any]] = {}
    for order in orders:
        item = districts.setdefault(order.district, {"district": order.district, "orders": 0, "revenue": 0})
        item["orders"] += 1
        if order.status == "completed":
            item["revenue"] += order.total
    services: dict[str, dict[str, Any]] = {}
    for order in orders:
        name = order.service.name
        item = services.setdefault(name, {"label": name, "revenue": 0, "orders": 0})
        item["orders"] += 1
        if order.status == "completed":
            item["revenue"] += order.total
    lead_count = sum(order.status in {"new", "confirmed", "assigned"} for order in orders)
    profile_breakdown = []
    for profile in PROFILE_DEFINITIONS:
        if profile_slug != "all" and profile["slug"] != profile_slug:
            continue
        profile_orders = [order for order in orders if order.profile_slug == profile["slug"]]
        profile_breakdown.append(
            {
                "profileSlug": profile["slug"],
                "profileName": profile["name"],
                "industry": profile["industry"],
                "orders": len(profile_orders),
                "revenue": sum(order.total for order in profile_orders if order.status == "completed"),
            }
        )
    return {
        "profileSlug": profile_slug,
        "period": period,
        "revenue": revenue,
        "orderCount": len(orders),
        "averageCheck": round(revenue / len(completed)) if completed else 0,
        "leads": lead_count,
        "conversionPercent": round(len(completed) / lead_count * 100, 1) if lead_count else 0,
        "payrollTotal": sum(item["payout"] for item in payroll),
        "payroll": payroll,
        "districts": sorted(districts.values(), key=lambda item: item["revenue"], reverse=True),
        "serviceBreakdown": sorted(services.values(), key=lambda item: item["revenue"], reverse=True),
        "profileBreakdown": profile_breakdown,
    }


def _change(current: int, previous: int) -> float:
    if not previous:
        return 100.0 if current else 0.0
    return round((current - previous) / previous * 100, 1)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
