from __future__ import annotations

import os
import sys
from pathlib import Path


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["APP_ENV"] = "testing"
os.environ["DATABASE_URL"] = f"sqlite:///{Path('/tmp/osp-tests.sqlite3')}"
os.environ["UPLOAD_DIR"] = "/tmp/osp-test-uploads"
os.environ["OSP_INIT_DB"] = "true"
os.environ["OSP_DEMO_ENABLED"] = "true"
os.environ["OSP_SHOW_DEMO_PASSWORD"] = "true"
os.environ["DEMO_PASSWORD"] = "DemoOmsk2026!"
os.environ["SESSION_SECRET"] = "osp-test-session-secret-do-not-use-in-production"


import pytest


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.database import Base, engine
    from app.main import app

    Base.metadata.drop_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
