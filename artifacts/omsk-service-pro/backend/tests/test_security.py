import pytest
from fastapi import HTTPException

from app.security import authenticate, new_tracking_token, token_digest


def test_demo_login_requires_correct_password():
    assert authenticate("dispatcher", "DemoOmsk2026!")["role"] == "dispatcher"
    with pytest.raises(HTTPException) as error:
        authenticate("dispatcher", "incorrect")
    assert error.value.status_code == 401


def test_tracking_token_is_long_and_only_digest_is_stored():
    token = new_tracking_token()

    assert len(token) >= 32
    assert token_digest(token) != token
    assert token_digest(token) == token_digest(token)
