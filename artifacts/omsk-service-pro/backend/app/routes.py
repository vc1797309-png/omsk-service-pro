from __future__ import annotations

import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from .catalog import (
    DISTRICTS,
    PROFILE_DEFINITIONS,
    estimate,
    get_profile_definition,
    public_profiles,
    serialize_service,
    status_label,
)
from .config import MAX_UPLOAD_BYTES, STAFF_FILE_TOKEN
from .database import get_db
from .documents import render_daily_route_pdf, render_order_pdf
from .metrics import get_analytics, get_dashboard, get_retention
from .models import (
    ActivityEvent,
    Customer,
    InventoryItem,
    InventoryMovement,
    OrderPhoto,
    Service,
    TeamMember,
    WorkOrderChecklistItem,
    WorkOrder,
)
from .schemas import (
    ChecklistUpdate,
    CalculationInput,
    CustomerInput,
    DemoLoginInput,
    InventoryMovementInput,
    LoginInput,
    OrderInput,
    OrderUpdate,
    PaymentInput,
    PublicBookingInput,
    ServiceUpdate,
    TeamMemberUpdate,
)
from .security import (
    authenticate,
    authenticate_demo_role,
    demo_info,
    new_tracking_token,
    require_roles,
    require_user,
    session_user,
    token_digest,
)
from .services import (
    activity_dict,
    add_activity,
    customer_dict,
    default_worker,
    inventory_dict,
    order_dict,
    photo_access_token_matches,
    photo_dict,
    scoped_orders,
    team_dict,
    tracking_url,
    worker_can_access_order,
)
from .storage import read_upload, save_upload


logger = logging.getLogger("omskservice.api")
router = APIRouter(prefix="/api/omskservice", tags=["omskservice"])
SAFE_STATUSES = {"new", "confirmed", "assigned", "on_way", "in_progress", "completed", "cancelled"}
OMSK_TZ = ZoneInfo("Asia/Omsk")
CHECKLIST_TEMPLATES: dict[str, list[tuple[str, str]]] = {
    "cleaning": [
        ("plan", "Согласовать план и список комнат"),
        ("before", "Зафиксировать состояние до уборки"),
        ("rooms", "Проверить комнаты, санузлы и окна"),
        ("after", "Проверить результат и добавить фото"),
    ],
    "water": [
        ("quantity", "Сверить количество бутылей 19 л"),
        ("return", "Проверить возврат пустой тары"),
        ("address", "Уточнить адрес и окно доставки"),
        ("handoff", "Подтвердить передачу заказа"),
    ],
    "windows": [
        ("diagnostics", "Зафиксировать неисправность"),
        ("parts", "Согласовать замену деталей"),
        ("test", "Проверить работу створок или техники"),
        ("documents", "Подготовить акт и гарантию"),
    ],
    "cargo": [
        ("cargo", "Подтвердить состав и массу груза"),
        ("vehicle", "Проверить машину и крепление груза"),
        ("access", "Уточнить адрес, подъезд и этаж выгрузки"),
        ("handoff", "Подтвердить выгрузку и сумму заказа"),
    ],
}
IMAGE_SIGNATURES = {
    "image/jpeg": lambda value: value.startswith(b"\xff\xd8\xff"),
    "image/png": lambda value: value.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda value: len(value) >= 12 and value[:4] == b"RIFF" and value[8:12] == b"WEBP",
}


@router.get("/auth/session")
def get_session(request: Request) -> dict[str, Any]:
    user = session_user(request)
    return {"authenticated": bool(user), "user": user}


@router.get("/auth/demo-info")
def get_demo_info() -> dict[str, Any]:
    return demo_info()


@router.post("/auth/login")
def login(payload: LoginInput, request: Request) -> dict[str, Any]:
    user = authenticate(payload.role, payload.password)
    request.session.clear()
    request.session["osp_user"] = user
    return {"authenticated": True, "user": user}


@router.post("/auth/demo-login")
def demo_login(payload: DemoLoginInput, request: Request) -> dict[str, Any]:
    user = authenticate_demo_role(payload.role)
    request.session.clear()
    request.session["osp_user"] = user
    return {"authenticated": True, "user": user}


@router.post("/auth/logout")
def logout(request: Request) -> dict[str, bool]:
    request.session.clear()
    return {"ok": True}


@router.get("/profiles")
def get_profiles(
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    del user
    return public_profiles(db)


@router.patch("/services/{serviceId}")
def update_service(
    serviceId: int,
    payload: ServiceUpdate,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin")
    service = db.get(Service, serviceId)
    if not service:
        raise HTTPException(status_code=404, detail="Услуга не найдена.")
    service.base_price = payload.basePrice
    service.active = payload.active
    add_activity(db, service.profile_slug, "Прайс-лист обновлён", service.name, user["name"])
    db.commit()
    db.refresh(service)
    return serialize_service(service)


@router.get("/dashboard")
def dashboard(
    profileSlug: str | None = None,
    period: str = "month",
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin", "dispatcher")
    profile = _profile_or_404(profileSlug or "cleaning")
    return get_dashboard(db, user, profile["slug"], period)


@router.get("/activities")
def activities(
    profileSlug: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    require_roles(user, "admin", "dispatcher")
    profile = _profile_or_404(profileSlug or "cleaning")
    events = (
        db.query(ActivityEvent)
        .filter(ActivityEvent.profile_slug == profile["slug"])
        .order_by(ActivityEvent.created_at.desc())
        .limit(30)
        .all()
    )
    return [activity_dict(event) for event in events]


@router.get("/orders")
def get_orders(
    profileSlug: str | None = None,
    status: str | None = None,
    query: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if profileSlug:
        _profile_or_404(profileSlug)
    rows = scoped_orders(db, user, profileSlug)
    if status:
        if status not in SAFE_STATUSES:
            raise HTTPException(status_code=400, detail="Неизвестный статус заказа.")
        rows = rows.filter(WorkOrder.status == status)
    search = (query or "").strip()
    if search:
        pattern = f"%{search[:120]}%"
        rows = rows.join(Customer).filter(
            or_(
                WorkOrder.order_number.ilike(pattern),
                WorkOrder.address.ilike(pattern),
                Customer.name.ilike(pattern),
                Customer.phone.ilike(pattern),
            )
        )
    orders = rows.order_by(WorkOrder.scheduled_at.asc(), WorkOrder.created_at.desc()).limit(250).all()
    return [order_dict(order) for order in orders]


@router.post("/orders", status_code=201)
def create_order(
    payload: OrderInput,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin", "dispatcher")
    order, token = _create_order(db, payload, user, public=False)
    return order_dict(order, token)


@router.get("/orders/{orderId}")
def get_order(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    return {
        "order": order_dict(order),
        "lineItems": order.line_items or [],
        "photos": [photo_dict(photo) for photo in order.photos],
    }


@router.patch("/orders/{orderId}")
def update_order(
    orderId: int,
    payload: OrderUpdate,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    changes = payload.model_dump(exclude_unset=True)
    if user["role"] == "worker":
        if set(changes) - {"status", "comment"}:
            raise HTTPException(status_code=403, detail="Исполнитель может менять только статус и заметку.")
        if changes.get("status") not in {None, "on_way", "in_progress", "completed"}:
            raise HTTPException(status_code=403, detail="Исполнитель не может назначать или отменять заказ.")
    else:
        require_roles(user, "admin", "dispatcher")
    if "teamId" in changes:
        team_id = changes.pop("teamId")
        assignee = db.get(TeamMember, team_id) if team_id else None
        if team_id and (assignee is None or assignee.profile_slug != order.profile_slug or assignee.role != "worker" or not assignee.active):
            raise HTTPException(status_code=400, detail="Выберите активного исполнителя этого профиля.")
        order.team_member_id = assignee.id if assignee else None
        if assignee and order.status == "new":
            order.status = "assigned"
    if "scheduledAt" in changes:
        order.scheduled_at = changes.pop("scheduledAt")
    if "status" in changes and changes["status"] is not None:
        order.status = changes["status"]
    if "comment" in changes:
        order.comment = changes["comment"] or None
    order.updated_at = datetime.now(timezone.utc)
    add_activity(db, order.profile_slug, "Заказ обновлён", f"{order.order_number}: {status_label(order.status)}", user["name"])
    db.commit()
    db.refresh(order)
    return order_dict(order)


@router.get("/orders/{orderId}/checklist")
def get_order_checklist(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    templates = CHECKLIST_TEMPLATES[order.profile_slug]
    saved = {
        item.item_key: item
        for item in db.query(WorkOrderChecklistItem).filter(WorkOrderChecklistItem.order_id == order.id).all()
    }
    return [
        {
            "key": key,
            "title": title,
            "completed": bool(saved[key].completed) if key in saved else False,
            "completedBy": saved[key].completed_by if key in saved else None,
        }
        for key, title in templates
    ]


@router.put("/orders/{orderId}/checklist")
def update_order_checklist(
    orderId: int,
    payload: ChecklistUpdate,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    templates = dict(CHECKLIST_TEMPLATES[order.profile_slug])
    submitted = {item.key: item.completed for item in payload.items}
    if len(submitted) != len(payload.items) or not set(submitted).issubset(templates):
        raise HTTPException(status_code=422, detail="Список чек-листа содержит неизвестные или повторяющиеся пункты.")
    saved = {
        item.item_key: item
        for item in db.query(WorkOrderChecklistItem).filter(WorkOrderChecklistItem.order_id == order.id).all()
    }
    for key, completed in submitted.items():
        record = saved.get(key)
        if record is None:
            record = WorkOrderChecklistItem(order_id=order.id, item_key=key, title=templates[key])
            db.add(record)
        record.title = templates[key]
        record.completed = completed
        record.completed_by = user["name"] if completed else None
        record.updated_at = datetime.now(timezone.utc)
    add_activity(db, order.profile_slug, "Чек-лист обновлён", order.order_number, user["name"])
    db.commit()
    db.refresh(order)
    return get_order_checklist(orderId, user, db)


@router.patch("/orders/{orderId}/payment")
def mark_payment(
    orderId: int,
    payload: PaymentInput,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    if user.get("role") != "worker":
        require_roles(user, "admin", "dispatcher")
    order.payment_method = payload.method
    order.payment_status = f"{payload.method}_received"
    order.updated_at = datetime.now(timezone.utc)
    method_label = "наличными" if payload.method == "cash" else "по СБП"
    add_activity(db, order.profile_slug, "Оплата отмечена", f"{order.order_number}: подтверждена оплата {method_label}.", user["name"])
    db.commit()
    db.refresh(order)
    return order_dict(order)


@router.post("/orders/{orderId}/photos", status_code=201)
async def upload_order_photo(
    orderId: int,
    file: UploadFile = File(...),
    category: str = Form(...),
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    if category not in {"before", "process", "after"}:
        raise HTTPException(status_code=400, detail="Выберите этап: до, процесс или после.")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Файл пуст.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Размер фотографии не должен превышать 10 МБ.")
    content_type = (file.content_type or "").lower()
    signature_check = IMAGE_SIGNATURES.get(content_type)
    if not signature_check or not signature_check(content):
        raise HTTPException(status_code=400, detail="Разрешены только корректные изображения JPG, PNG и WebP.")
    extensions = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
    safe_name = Path(file.filename or "photo").name[:180]
    extension = extensions[content_type]
    key = f"orders/{order.id}/{uuid.uuid4().hex}{extension}"
    try:
        backend, storage_key = save_upload(key, content, content_type)
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    photo = OrderPhoto(
        order_id=order.id,
        file_name=safe_name,
        content_type=content_type,
        size=len(content),
        category=category,
        storage_backend=backend,
        storage_key=storage_key,
    )
    db.add(photo)
    add_activity(db, order.profile_slug, "Фото добавлено", f"{order.order_number}: {category}", user["name"])
    db.commit()
    db.refresh(photo)
    return photo_dict(photo)


@router.post("/orders/{orderId}/tracking-link")
def create_tracking_link(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    require_roles(user, "admin", "dispatcher")
    order = _order_or_404(db, orderId)
    token = new_tracking_token()
    order.tracking_token_hash = token_digest(token)
    order.updated_at = datetime.now(timezone.utc)
    add_activity(db, order.profile_slug, "Создана ссылка", f"Для заказа {order.order_number} обновлена ссылка отслеживания.", user["name"])
    db.commit()
    return {"url": tracking_url(token), "token": token}


@router.get("/orders/{orderId}/route-sheet.pdf")
def route_sheet(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    content = render_order_pdf(order, "route")
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="route-{order.order_number}.pdf"'},
    )


@router.get("/orders/{orderId}/work-act.pdf")
def work_act(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    content = render_order_pdf(order, "act")
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="act-{order.order_number}.pdf"'},
    )


@router.get("/orders/{orderId}/warranty.pdf")
def warranty_pdf(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    content = render_order_pdf(order, "warranty")
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="warranty-{order.order_number}.pdf"'},
    )


@router.get("/orders/{orderId}/waybill.pdf")
def waybill_pdf(
    orderId: int,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    order = _order_or_404(db, orderId)
    _ensure_order_access(db, user, order)
    content = render_order_pdf(order, "waybill")
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="waybill-{order.order_number}.pdf"'},
    )


@router.get("/files/{photoId}/{token}")
def get_order_photo(
    photoId: int,
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    photo = _authorized_order_photo(photoId, token, request, db)
    return _photo_response(photo)


@router.get("/uploads/{photoId}/{token}")
def get_local_order_photo(
    photoId: int,
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> Response:
    photo = _authorized_order_photo(photoId, token, request, db)
    if photo.storage_backend != "local":
        raise HTTPException(status_code=404, detail="Локальная фотография не найдена.")
    return _photo_response(photo)


def _authorized_order_photo(photo_id: int, token: str, request: Request, db: Session) -> OrderPhoto:
    photo = db.get(OrderPhoto, photo_id)
    if not photo:
        raise HTTPException(status_code=404, detail="Фотография не найдена.")
    order = _order_or_404(db, photo.order_id)
    if token == STAFF_FILE_TOKEN:
        user = require_user(request)
        _ensure_order_access(db, user, order)
    elif not photo_access_token_matches(order, token):
        raise HTTPException(status_code=404, detail="Ссылка на фотографию недействительна.")
    return photo


def _photo_response(photo: OrderPhoto) -> Response:
    try:
        content, stored_type = read_upload(photo.storage_backend, photo.storage_key)
    except (FileNotFoundError, RuntimeError) as error:
        raise HTTPException(status_code=404, detail="Фотография больше недоступна.") from error
    return Response(content=content, media_type=stored_type or photo.content_type, headers={"Cache-Control": "private, max-age=300"})


@router.get("/customers")
def get_customers(
    profileSlug: str | None = None,
    query: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if profileSlug:
        _profile_or_404(profileSlug)
    customers_query = db.query(Customer)
    if profileSlug:
        customers_query = customers_query.filter(Customer.profile_slug == profileSlug)
    if user["role"] == "worker":
        visible_ids = [
            row[0]
            for row in scoped_orders(db, user, profileSlug).with_entities(WorkOrder.customer_id).distinct().all()
        ]
        customers_query = customers_query.filter(Customer.id.in_(visible_ids)) if visible_ids else customers_query.filter(Customer.id == -1)
    search = (query or "").strip()
    if search:
        pattern = f"%{search[:120]}%"
        customers_query = customers_query.filter(
            or_(Customer.name.ilike(pattern), Customer.phone.ilike(pattern), Customer.district.ilike(pattern))
        )
    customers = customers_query.order_by(Customer.name).limit(250).all()
    result = []
    for customer in customers:
        orders = db.query(WorkOrder).filter(WorkOrder.customer_id == customer.id).all()
        if user["role"] == "worker":
            orders = [order for order in orders if worker_can_access_order(db, user, order)]
        result.append(customer_dict(customer, orders))
    return result


@router.post("/customers", status_code=201)
def create_customer(
    payload: CustomerInput,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin", "dispatcher")
    _profile_or_404(payload.profileSlug)
    customer = (
        db.query(Customer)
        .filter(Customer.profile_slug == payload.profileSlug, Customer.phone == payload.phone)
        .first()
    )
    if customer is None:
        customer = Customer(
            profile_slug=payload.profileSlug,
            name=payload.name,
            phone=payload.phone,
            email=payload.email,
            district=payload.district,
            address=payload.address,
            comment=payload.comment or None,
        )
        db.add(customer)
        add_activity(db, payload.profileSlug, "Добавлен клиент", payload.name, user["name"])
    else:
        customer.name = payload.name
        customer.email = payload.email
        customer.district = payload.district
        customer.address = payload.address
        customer.comment = payload.comment or None
    db.commit()
    db.refresh(customer)
    orders = db.query(WorkOrder).filter(WorkOrder.customer_id == customer.id).all()
    return customer_dict(customer, orders)


@router.get("/team")
def get_team(
    profileSlug: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if profileSlug:
        _profile_or_404(profileSlug)
    query = db.query(TeamMember)
    if profileSlug:
        query = query.filter(TeamMember.profile_slug == profileSlug)
    if user["role"] == "worker":
        own = default_worker(db, profileSlug or "cleaning")
        query = query.filter(TeamMember.id == (own.id if own else -1))
    return [team_dict(member, db) for member in query.order_by(TeamMember.profile_slug, TeamMember.role, TeamMember.name).all()]


@router.patch("/team/{teamMemberId}")
def update_team_member(
    teamMemberId: int,
    payload: TeamMemberUpdate,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin")
    member = db.get(TeamMember, teamMemberId)
    if not member:
        raise HTTPException(status_code=404, detail="Сотрудник не найден.")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(member, {"payrollPercent": "payroll_percent"}.get(key, key), value)
    add_activity(db, member.profile_slug, "Данные сотрудника изменены", member.name, user["name"])
    db.commit()
    db.refresh(member)
    return team_dict(member, db)


@router.get("/routes/today")
def today_route(
    profileSlug: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if profileSlug:
        _profile_or_404(profileSlug)
    today = datetime.now(OMSK_TZ).date()
    orders = scoped_orders(db, user, profileSlug).all()
    stops = [
        order
        for order in orders
        if order.scheduled_at and _as_utc(order.scheduled_at).astimezone(OMSK_TZ).date() == today
    ]
    stops.sort(key=lambda order: (order.scheduled_at or datetime.max.replace(tzinfo=timezone.utc), order.id))
    result = []
    for index, order in enumerate(stops, start=1):
        latitude, longitude = DISTRICTS.get(order.district, DISTRICTS["Центральный округ"])
        result.append(
            {
                "orderId": order.id,
                "orderNumber": order.order_number,
                "customerName": order.customer.name,
                "phone": order.customer.phone,
                "address": order.address,
                "district": order.district,
                "status": order.status,
                "scheduledAt": order.scheduled_at.isoformat() if order.scheduled_at else None,
                "latitude": latitude,
                "longitude": longitude,
                "total": order.total,
                "serviceName": order.service.name,
                "stopNumber": index,
                "teamMemberId": order.team_member_id,
                "teamMemberName": order.assignee.name if order.assignee else "Не назначен",
                "comment": order.comment,
                "paymentStatus": order.payment_status,
            }
        )
    return result


@router.get("/routes/today.pdf")
def daily_route_pdf(
    profileSlug: str,
    teamMemberId: int | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    profile = _profile_or_404(profileSlug)
    role = user.get("role")
    if role not in {"admin", "dispatcher", "worker"}:
        raise HTTPException(status_code=403, detail="У этой роли нет доступа к маршрутам.")

    member: TeamMember | None = None
    if role == "worker":
        member = default_worker(db, profileSlug)
        if not member or (teamMemberId is not None and teamMemberId != member.id):
            raise HTTPException(status_code=403, detail="Можно скачать только свой маршрут.")
    elif teamMemberId is not None:
        member = db.get(TeamMember, teamMemberId)
        if not member or member.profile_slug != profileSlug:
            raise HTTPException(status_code=404, detail="Исполнитель этого профиля не найден.")

    today = datetime.now(OMSK_TZ).date()
    orders = [
        order
        for order in scoped_orders(db, user, profileSlug).all()
        if order.scheduled_at and _as_utc(order.scheduled_at).astimezone(OMSK_TZ).date() == today
    ]
    if member:
        orders = [order for order in orders if order.team_member_id == member.id]
    orders.sort(key=lambda order: (_as_utc(order.scheduled_at), order.id))

    content = render_daily_route_pdf(orders, profile["name"], member, today)
    suffix = f"-{member.id}" if member else "-all"
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="route-{profileSlug}-{today:%Y%m%d}{suffix}.pdf"'},
    )


@router.get("/inventory")
def get_inventory(
    profileSlug: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    require_roles(user, "admin", "dispatcher")
    if profileSlug:
        _profile_or_404(profileSlug)
    query = db.query(InventoryItem)
    if profileSlug:
        query = query.filter(InventoryItem.profile_slug == profileSlug)
    return [inventory_dict(item) for item in query.order_by(InventoryItem.category, InventoryItem.name).all()]


@router.post("/inventory/{itemId}/movements", status_code=201)
def create_inventory_movement(
    itemId: int,
    payload: InventoryMovementInput,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin", "dispatcher")
    if payload.quantity == 0:
        raise HTTPException(status_code=400, detail="Укажите ненулевое изменение остатка.")
    item = db.get(InventoryItem, itemId)
    if not item:
        raise HTTPException(status_code=404, detail="Позиция склада не найдена.")
    next_quantity = item.quantity + payload.quantity
    if next_quantity < 0:
        raise HTTPException(status_code=409, detail="Нельзя списать больше, чем есть на складе.")
    item.quantity = next_quantity
    movement = InventoryMovement(
        item_id=item.id,
        quantity=payload.quantity,
        reason=payload.reason,
        created_by=user["name"],
    )
    db.add(movement)
    add_activity(
        db,
        item.profile_slug,
        "Остаток изменён",
        f"{item.name}: {payload.quantity:+g} {item.unit}. {payload.reason}",
        user["name"],
    )
    db.commit()
    db.refresh(item)
    return inventory_dict(item)


@router.get("/retention")
def retention(
    profileSlug: str | None = None,
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    require_roles(user, "admin", "dispatcher")
    profile = _profile_or_404(profileSlug or "cleaning")
    return get_retention(db, user, profile["slug"])


@router.get("/analytics")
def analytics(
    profileSlug: str | None = None,
    period: str = "month",
    user: dict[str, Any] = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    require_roles(user, "admin", "dispatcher")
    if profileSlug == "all":
        require_roles(user, "admin")
        return get_analytics(db, user, "all", period)
    profile = _profile_or_404(profileSlug or "cleaning")
    return get_analytics(db, user, profile["slug"], period)


@router.get("/public/profiles")
def get_public_profiles(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    return public_profiles(db)


@router.post("/public/calculate")
def calculate_public_estimate(
    payload: CalculationInput,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _profile_or_404(payload.profileSlug)
    service = _service_or_404(db, payload.serviceId, payload.profileSlug)
    return _public_estimate(service, payload.parameters.model_dump())


@router.post("/public/bookings", status_code=201)
async def create_public_booking(
    payload: PublicBookingInput,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order, token = _create_order(db, payload, {"name": "Сайт"}, public=True)
    try:
        await _notify_telegram(
            f"Новая заявка {order.order_number}\n"
            f"{order.customer.name}, {order.customer.phone}\n"
            f"{order.service.name}: {order.total:,} ₽".replace(",", " ")
        )
    except Exception:
        logger.warning("Telegram notification failed for order %s", order.order_number)
    return {
        "orderId": order.id,
        "orderNumber": order.order_number,
        "trackerToken": token,
        "trackerUrl": tracking_url(token),
        "estimate": _public_estimate(order.service, order.parameters),
    }


@router.get("/public/orders/{token}")
def public_order_tracking(
    token: str,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if len(token) < 32 or len(token) > 128:
        raise HTTPException(status_code=404, detail="Ссылка отслеживания недействительна.")
    order = db.query(WorkOrder).filter(WorkOrder.tracking_token_hash == token_digest(token)).first()
    if not order:
        raise HTTPException(status_code=404, detail="Ссылка отслеживания недействительна или отозвана.")
    return {
        "orderNumber": order.order_number,
        "status": order.status,
        "statusLabel": status_label(order.status),
        "customerName": order.customer.name.split()[0],
        "scheduledAt": order.scheduled_at.isoformat() if order.scheduled_at else None,
        "total": order.total,
        "serviceName": order.service.name,
        "photos": [photo_dict(photo, token) for photo in order.photos],
        "updatedAt": order.updated_at.isoformat(),
    }


def _profile_or_404(slug: str) -> dict[str, Any]:
    profile = get_profile_definition(slug)
    if profile is None:
        raise HTTPException(status_code=404, detail="Профиль услуг не найден.")
    return profile


def _service_or_404(db: Session, service_id: int, profile_slug: str) -> Service:
    service = db.query(Service).filter(Service.id == service_id, Service.profile_slug == profile_slug, Service.active.is_(True)).first()
    if service is None:
        raise HTTPException(status_code=404, detail="Услуга не найдена в выбранном профиле.")
    return service


def _public_estimate(service: Service, parameters: dict[str, Any]) -> dict[str, Any]:
    result = estimate(service, parameters)
    result.pop("quantity", None)
    return result


def _create_order(
    db: Session,
    payload: OrderInput | PublicBookingInput,
    actor: dict[str, Any],
    public: bool,
) -> tuple[WorkOrder, str]:
    _profile_or_404(payload.profileSlug)
    service = _service_or_404(db, payload.serviceId, payload.profileSlug)
    customer = (
        db.query(Customer)
        .filter(Customer.profile_slug == payload.profileSlug, Customer.phone == payload.customerPhone)
        .first()
    )
    if customer is None:
        customer = Customer(
            profile_slug=payload.profileSlug,
            name=payload.customerName,
            phone=payload.customerPhone,
            district=payload.district,
            address=payload.address,
        )
        db.add(customer)
        db.flush()
    else:
        customer.name = payload.customerName
        customer.district = payload.district
        customer.address = payload.address
    parameters = payload.parameters.model_dump()
    pricing = estimate(service, parameters)
    team_member_id = None
    scheduled_at = payload.preferredAt if public else payload.scheduledAt
    if not public and payload.teamId:
        member = db.get(TeamMember, payload.teamId)
        if not member or member.profile_slug != payload.profileSlug or member.role != "worker" or not member.active:
            raise HTTPException(status_code=400, detail="Выберите активного исполнителя этого профиля.")
        team_member_id = member.id
    now = datetime.now(timezone.utc)
    token = new_tracking_token()
    profile_index = next(index for index, item in enumerate(PROFILE_DEFINITIONS, start=1) if item["slug"] == payload.profileSlug)
    order = WorkOrder(
        order_number=f"OMS-{now:%y%m}-{profile_index}{uuid.uuid4().hex[:4].upper()}",
        profile_slug=payload.profileSlug,
        customer_id=customer.id,
        service_id=service.id,
        team_member_id=team_member_id,
        status="new" if public or not team_member_id else "assigned",
        scheduled_at=scheduled_at,
        district=payload.district,
        address=payload.address,
        total=pricing["total"],
        quantity=pricing["quantity"],
        unit=service.unit,
        parameters=parameters,
        line_items=pricing["lines"],
        tracking_token_hash=token_digest(token),
        comment=payload.comment or None,
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    db.flush()
    add_activity(
        db,
        payload.profileSlug,
        "Новая заявка" if public else "Заказ создан",
        f"{order.order_number}: {customer.name}, {service.name}.",
        actor.get("name", "Сайт"),
    )
    db.commit()
    db.refresh(order)
    return order, token


def _order_or_404(db: Session, order_id: int) -> WorkOrder:
    order = db.get(WorkOrder, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Заказ не найден.")
    return order


def _ensure_order_access(db: Session, user: dict[str, Any], order: WorkOrder) -> None:
    if not worker_can_access_order(db, user, order):
        raise HTTPException(status_code=404, detail="Заказ не найден или не назначен этой бригаде.")


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


async def _notify_telegram(message: str) -> bool:
    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN")
    chat_id = os.environ.get("TELEGRAM_CHAT_ID")
    if not bot_token or not chat_id:
        return False
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.post(url, json={"chat_id": chat_id, "text": message})
        response.raise_for_status()
    return True
