from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


Role = Literal["admin", "dispatcher", "worker"]
OrderStatus = Literal["new", "confirmed", "assigned", "on_way", "in_progress", "completed", "cancelled"]
PaymentMethod = Literal["cash", "sbp"]
PhotoCategory = Literal["before", "process", "after"]


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginInput(StrictInput):
    role: Role
    password: str = Field(min_length=1, max_length=120)


class DemoLoginInput(StrictInput):
    role: Role


class CalculationParameters(BaseModel):
    quantity: float = Field(default=1, ge=0, le=10000)
    area: float = Field(default=0, ge=0, le=10000)
    rooms: float = Field(default=0, ge=0, le=100)
    bathrooms: float = Field(default=1, ge=0, le=20)
    windows: float = Field(default=0, ge=0, le=300)
    sofa: float = Field(default=0, ge=0, le=10)
    urgent: float = Field(default=0, ge=0, le=1)
    floors: float = Field(default=1, ge=0, le=100)
    tonnage: float = Field(default=0, ge=0, le=1000)
    volume: float = Field(default=0, ge=0, le=1000)
    bottles: float = Field(default=0, ge=0, le=1000)
    returnedBottles: float = Field(default=0, ge=0, le=1000)
    distanceKm: float = Field(default=0, ge=0, le=10000)
    comment: str = Field(default="", max_length=1000)


class CalculationInput(StrictInput):
    profileSlug: str = Field(min_length=2, max_length=40)
    serviceId: int = Field(gt=0)
    parameters: CalculationParameters


class OrderInput(StrictInput):
    profileSlug: str = Field(min_length=2, max_length=40)
    customerName: str = Field(min_length=2, max_length=120)
    customerPhone: str = Field(min_length=7, max_length=30)
    district: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=4, max_length=240)
    serviceId: int = Field(gt=0)
    parameters: CalculationParameters
    scheduledAt: datetime | None = None
    teamId: int | None = None
    comment: str = Field(default="", max_length=1000)


class OrderUpdate(StrictInput):
    status: OrderStatus | None = None
    scheduledAt: datetime | None = None
    teamId: int | None = None
    comment: str | None = Field(default=None, max_length=1000)


class PaymentInput(StrictInput):
    method: PaymentMethod


class CustomerInput(StrictInput):
    profileSlug: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=30)
    email: str | None = Field(default=None, max_length=180)
    district: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=4, max_length=240)
    comment: str = Field(default="", max_length=1000)


class TeamMemberUpdate(StrictInput):
    phone: str | None = Field(default=None, min_length=7, max_length=30)
    vehicle: str | None = Field(default=None, max_length=120)
    payrollPercent: float | None = Field(default=None, ge=0, le=100)
    active: bool | None = None


class ServiceUpdate(StrictInput):
    basePrice: int = Field(ge=0, le=10_000_000)
    active: bool


class ChecklistItemInput(StrictInput):
    key: str = Field(min_length=2, max_length=40)
    completed: bool


class ChecklistUpdate(StrictInput):
    items: list[ChecklistItemInput] = Field(min_length=1, max_length=20)


class InventoryMovementInput(StrictInput):
    quantity: float
    reason: str = Field(min_length=2, max_length=240)


class PublicBookingInput(StrictInput):
    profileSlug: str = Field(min_length=2, max_length=40)
    customerName: str = Field(min_length=2, max_length=120)
    customerPhone: str = Field(min_length=7, max_length=30)
    district: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=4, max_length=240)
    serviceId: int = Field(gt=0)
    parameters: CalculationParameters
    preferredAt: datetime | None = None
    comment: str = Field(default="", max_length=1000)
