from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Any

from fastapi import HTTPException, Request

from .config import DEMO_ENABLED, DEMO_PASSWORD, SHOW_DEMO_PASSWORD


ROLE_USERS: dict[str, dict[str, str]] = {
    "admin": {
        "id": "demo-admin",
        "name": "Демо-администратор",
        "email": "admin@omskservice.ru",
        "teamName": "Управление",
    },
    "dispatcher": {
        "id": "demo-dispatcher",
        "name": "Демо-диспетчер",
        "email": "dispatcher@omskservice.ru",
        "teamName": "Диспетчерская",
    },
    "worker": {
        "id": "demo-worker",
        "name": "Демо-исполнитель",
        "email": "master@omskservice.ru",
        "teamName": "Выездная бригада",
    },
}

ROLE_TITLES = {
    "admin": "Владелец / администратор",
    "dispatcher": "Диспетчер / логист",
    "worker": "Полевой сотрудник / водитель",
}


def session_user(request: Request) -> dict[str, Any] | None:
    user = request.session.get("osp_user")
    return user if isinstance(user, dict) else None


def require_user(request: Request) -> dict[str, Any]:
    user = session_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Войдите в рабочий кабинет.")
    return user


def require_roles(user: dict[str, Any], *roles: str) -> None:
    if user.get("role") not in roles:
        raise HTTPException(status_code=403, detail="У этой роли нет доступа к действию.")


def demo_info() -> dict[str, Any]:
    return {
        "enabled": DEMO_ENABLED,
        "showPassword": SHOW_DEMO_PASSWORD and DEMO_ENABLED and bool(DEMO_PASSWORD),
        "roles": [
            {
                "role": role,
                "title": ROLE_TITLES[role],
                "name": values["name"],
                "email": values["email"],
            }
            for role, values in ROLE_USERS.items()
        ],
        "passwordHint": DEMO_PASSWORD if SHOW_DEMO_PASSWORD and DEMO_ENABLED else None,
    }


def authenticate(role: str, password: str) -> dict[str, str]:
    if not DEMO_ENABLED:
        raise HTTPException(status_code=403, detail="Демо-вход отключён.")
    if role not in ROLE_USERS or not DEMO_PASSWORD or not hmac.compare_digest(password, DEMO_PASSWORD):
        raise HTTPException(status_code=401, detail="Неверная роль или пароль.")
    return {"role": role, **ROLE_USERS[role]}


def authenticate_demo_role(role: str) -> dict[str, str]:
    if not DEMO_ENABLED:
        raise HTTPException(status_code=403, detail="Демо-вход отключён.")
    if role not in ROLE_USERS:
        raise HTTPException(status_code=400, detail="Неизвестная демо-роль.")
    return {"role": role, **ROLE_USERS[role]}


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_tracking_token() -> str:
    return secrets.token_urlsafe(36)
