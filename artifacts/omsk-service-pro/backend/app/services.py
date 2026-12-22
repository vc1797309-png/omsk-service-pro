from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Query, Session

from .catalog import DISTRICTS, status_label
from .config import BASE_PATH, STAFF_FILE_TOKEN
from .models import ActivityEvent, Customer, InventoryItem, OrderPhoto, TeamMember, WorkOrder
from .security import token_digest
from .storage import signed_read_url


def iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def tracking_url(token: str) -> str:
    base = BASE_PATH.rstrip("/")
    return f"{base}/order/{token}" if base else f"/order/{token}"


def default_worker(db: Session, profile_slug: str) -> TeamMember | None:
    return (
        db.query(TeamMember)
        .filter(
            TeamMember.profile_slug == profile_slug,
            TeamMember.role == "worker",
            TeamMember.active.is_(True),
        )
        .order_by(TeamMember.id)
        .first()
    )


def worker_can_access_order(db: Session, user: dict[str, Any], order: WorkOrder) -> bool:
    if user.get("role") != "worker":
        return True
    worker = default_worker(db, order.profile_slug)
    return bool(worker and order.team_member_id == worker.id)


def scoped_orders(db: Session, user: dict[str, Any], profile_slug: str | None = None) -> Query:
    query = db.query(WorkOrder)
    if profile_slug:
        query = query.filter(WorkOrder.profile_slug == profile_slug)
    if user.get("role") == "worker":
        slugs = (
            [profile_slug]
            if profile_slug
            else [row[0] for row in db.query(TeamMember.profile_slug).filter(TeamMember.role == "worker").distinct().all()]
        )
        worker_ids = [
            member.id
            for slug in slugs
            if slug and (member := default_worker(db, slug)) is not None
        ]
        query = query.filter(WorkOrder.team_member_id.in_(worker_ids)) if worker_ids else query.filter(WorkOrder.id == -1)
    return query


def order_dict(order: WorkOrder, tracker_token: str | None = None) -> dict[str, Any]:
    latitude, longitude = DISTRICTS.get(order.district, DISTRICTS["Центральный округ"])
    customer = order.customer
    service = order.service
    assignee = order.assignee
    return {
        "id": order.id,
        "orderNumber": order.order_number,
        "profileSlug": order.profile_slug,
        "serviceName": service.name,
        "customerName": customer.name,
        "customerPhone": customer.phone,
        "district": order.district,
        "address": order.address,
        "status": order.status,
        "statusLabel": status_label(order.status),
        "scheduledAt": iso(order.scheduled_at),
        "teamId": order.team_member_id,
        "teamName": assignee.team_name if assignee else None,
        "workerName": assignee.name if assignee and assignee.role == "worker" else None,
        "total": order.total,
        "paymentStatus": order.payment_status,
        "paymentMethod": order.payment_method,
        "quantity": order.quantity,
        "unit": order.unit,
        "createdAt": iso(order.created_at),
        "updatedAt": iso(order.updated_at),
        "trackerUrl": tracking_url(tracker_token) if tracker_token else None,
        "latitude": latitude,
        "longitude": longitude,
        "comment": order.comment,
    }


def photo_dict(photo: OrderPhoto, tracker_token: str | None = None) -> dict[str, Any]:
    url = signed_read_url(photo.storage_key) if photo.storage_backend == "s3" else None
    if not url:
        file_token = tracker_token or STAFF_FILE_TOKEN
        route = "uploads" if photo.storage_backend == "local" else "files"
        url = f"/api/omskservice/{route}/{photo.id}/{file_token}"
    return {
        "id": photo.id,
        "orderId": photo.order_id,
        "fileName": photo.file_name,
        "contentType": photo.content_type,
        "size": photo.size,
        "category": photo.category,
        "url": url,
        "createdAt": iso(photo.created_at),
    }


def customer_dict(customer: Customer, orders: list[WorkOrder]) -> dict[str, Any]:
    last_order = max((order.created_at for order in orders), default=None)
    return {
        "id": customer.id,
        "profileSlug": customer.profile_slug,
        "name": customer.name,
        "phone": customer.phone,
        "email": customer.email,
        "district": customer.district,
        "address": customer.address,
        "ordersCount": len(orders),
        "totalSpent": sum(order.total for order in orders if order.payment_status != "unpaid"),
        "lastOrderAt": iso(last_order),
        "outstandingBottles": customer.outstanding_bottles,
    }


def team_dict(member: TeamMember, db: Session) -> dict[str, Any]:
    orders = db.query(WorkOrder).filter(WorkOrder.team_member_id == member.id).all()
    month_key = datetime.now().strftime("%Y-%m")
    completed_this_month = sum(
        1
        for order in orders
        if order.status == "completed" and order.updated_at.strftime("%Y-%m") == month_key
    )
    return {
        "id": member.id,
        "profileSlug": member.profile_slug,
        "name": member.name,
        "role": member.role,
        "teamName": member.team_name,
        "phone": member.phone,
        "vehicle": member.vehicle,
        "workload": sum(order.status not in {"completed", "cancelled"} for order in orders),
        "completedThisMonth": completed_this_month,
        "payrollPercent": member.payroll_percent,
        "active": member.active,
    }


def inventory_dict(item: InventoryItem) -> dict[str, Any]:
    return {
        "id": item.id,
        "profileSlug": item.profile_slug,
        "name": item.name,
        "category": item.category,
        "unit": item.unit,
        "quantity": item.quantity,
        "minimum": item.minimum,
        "reserved": item.reserved,
        "location": item.location,
    }


def activity_dict(event: ActivityEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "profileSlug": event.profile_slug,
        "action": event.action,
        "details": event.details,
        "actor": event.actor,
        "createdAt": iso(event.created_at),
    }


def add_activity(
    db: Session,
    profile_slug: str,
    action: str,
    details: str,
    actor: str,
) -> ActivityEvent:
    event = ActivityEvent(profile_slug=profile_slug, action=action, details=details, actor=actor)
    db.add(event)
    return event


def photo_access_token_matches(order: WorkOrder, token: str) -> bool:
    return bool(order.tracking_token_hash and token_digest(token) == order.tracking_token_hash)
