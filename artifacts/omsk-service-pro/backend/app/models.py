from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Customer(Base):
    __tablename__ = "osp_customers"
    __table_args__ = (UniqueConstraint("profile_slug", "phone", name="uq_osp_customer_profile_phone"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(30), index=True)
    email: Mapped[str | None] = mapped_column(String(180), nullable=True)
    district: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(240))
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    outstanding_bottles: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    orders: Mapped[list["WorkOrder"]] = relationship(back_populates="customer")


class TeamMember(Base):
    __tablename__ = "osp_team_members"
    __table_args__ = (UniqueConstraint("profile_slug", "name", name="uq_osp_team_profile_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(24), default="worker")
    team_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(30))
    vehicle: Mapped[str | None] = mapped_column(String(120), nullable=True)
    payroll_percent: Mapped[float] = mapped_column(Float, default=35)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    orders: Mapped[list["WorkOrder"]] = relationship(back_populates="assignee")


class Service(Base):
    __tablename__ = "osp_services"
    __table_args__ = (UniqueConstraint("profile_slug", "name", name="uq_osp_service_profile_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(String(500))
    unit: Mapped[str] = mapped_column(String(40))
    base_price: Mapped[int] = mapped_column(Integer)
    pricing_model: Mapped[str] = mapped_column(String(32))
    calculator_fields: Mapped[list[dict[str, object]]] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    orders: Mapped[list["WorkOrder"]] = relationship(back_populates="service")


class WorkOrder(Base):
    __tablename__ = "osp_work_orders"
    __table_args__ = (UniqueConstraint("order_number", name="uq_osp_order_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_number: Mapped[str] = mapped_column(String(32), index=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("osp_customers.id"))
    service_id: Mapped[int] = mapped_column(ForeignKey("osp_services.id"))
    team_member_id: Mapped[int | None] = mapped_column(ForeignKey("osp_team_members.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="new", index=True)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    district: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(240))
    total: Mapped[int] = mapped_column(Integer, default=0)
    quantity: Mapped[float] = mapped_column(Float, default=1)
    unit: Mapped[str] = mapped_column(String(40), default="за заказ")
    parameters: Mapped[dict[str, object]] = mapped_column(JSON, default=dict)
    line_items: Mapped[list[dict[str, object]]] = mapped_column(JSON, default=list)
    payment_status: Mapped[str] = mapped_column(String(24), default="unpaid")
    payment_method: Mapped[str | None] = mapped_column(String(16), nullable=True)
    tracking_token_hash: Mapped[str] = mapped_column(String(64), index=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)
    customer: Mapped[Customer] = relationship(back_populates="orders")
    service: Mapped[Service] = relationship(back_populates="orders")
    assignee: Mapped[TeamMember | None] = relationship(back_populates="orders")
    photos: Mapped[list["OrderPhoto"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderPhoto(Base):
    __tablename__ = "osp_order_photos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("osp_work_orders.id"), index=True)
    file_name: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(80))
    size: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(24), default="process")
    storage_backend: Mapped[str] = mapped_column(String(16))
    storage_key: Mapped[str] = mapped_column(String(600))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    order: Mapped[WorkOrder] = relationship(back_populates="photos")


class WorkOrderChecklistItem(Base):
    __tablename__ = "osp_order_checklist_items"
    __table_args__ = (UniqueConstraint("order_id", "item_key", name="uq_osp_checklist_order_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("osp_work_orders.id"), index=True)
    item_key: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(180))
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    completed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class InventoryItem(Base):
    __tablename__ = "osp_inventory_items"
    __table_args__ = (UniqueConstraint("profile_slug", "name", name="uq_osp_inventory_profile_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80))
    unit: Mapped[str] = mapped_column(String(40))
    quantity: Mapped[float] = mapped_column(Float, default=0)
    minimum: Mapped[float] = mapped_column(Float, default=0)
    reserved: Mapped[float] = mapped_column(Float, default=0)
    location: Mapped[str] = mapped_column(String(160))
    movements: Mapped[list["InventoryMovement"]] = relationship(back_populates="item", cascade="all, delete-orphan")


class InventoryMovement(Base):
    __tablename__ = "osp_inventory_movements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("osp_inventory_items.id"), index=True)
    quantity: Mapped[float] = mapped_column(Float)
    reason: Mapped[str] = mapped_column(String(240))
    created_by: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    item: Mapped[InventoryItem] = relationship(back_populates="movements")


class ActivityEvent(Base):
    __tablename__ = "osp_activity_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    profile_slug: Mapped[str] = mapped_column(String(40), index=True)
    action: Mapped[str] = mapped_column(String(80))
    details: Mapped[str] = mapped_column(String(500))
    actor: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True)
