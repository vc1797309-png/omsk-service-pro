import pytest
from fastapi import HTTPException

from app.security import authenticate, new_tracking_token, token_digest


def test_demo_login_requires_correct_password():
    assert authenticate("dispatcher", "DemoOmsk2026!")["role"] == "dispatcher"
    with pytest.raises(HTTPException) as error:
        authenticate("dispatcher", "incorrect")
    assert error.value.status_code == 401


def test_production_config_allows_passwordless_quick_demo(monkeypatch):
    from app import config

    monkeypatch.setattr(config, "IS_PRODUCTION", True)
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost/db")
    monkeypatch.setenv("SESSION_SECRET", "test-production-session-secret")
    monkeypatch.setenv("OSP_DEMO_ENABLED", "true")
    monkeypatch.delenv("DEMO_PASSWORD", raising=False)

    config.validate_production_config()


def test_tracking_token_is_long_and_only_digest_is_stored():
    token = new_tracking_token()

    assert len(token) >= 32
    assert token_digest(token) != token
    assert token_digest(token) == token_digest(token)
