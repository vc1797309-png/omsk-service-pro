from __future__ import annotations

from sqlalchemy import create_engine, func, inspect, select
from sqlalchemy.orm import sessionmaker


def test_auto_seed_creates_demo_data_only_when_enabled_and_team_is_empty(monkeypatch, tmp_path):
    import app.main as main

    from app.models import TeamMember, WorkOrder

    engine = create_engine(
        f"sqlite:///{tmp_path / 'auto-seed.sqlite3'}",
        connect_args={"check_same_thread": False},
    )
    test_sessions = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setattr(main, "SessionLocal", test_sessions)
    monkeypatch.setattr(main, "IS_PRODUCTION", True)
    monkeypatch.setenv("OSP_AUTO_SEED", "false")

    main._auto_seed_production_database()
    assert not inspect(engine).has_table(TeamMember.__tablename__)

    monkeypatch.setenv("OSP_AUTO_SEED", "true")
    main._auto_seed_production_database()
    with test_sessions() as db:
        team_count = db.scalar(select(func.count()).select_from(TeamMember))
        order_count = db.scalar(select(func.count()).select_from(WorkOrder))
    assert team_count and team_count > 0
    assert order_count and order_count > 0

    main._auto_seed_production_database()
    with test_sessions() as db:
        assert db.scalar(select(func.count()).select_from(TeamMember)) == team_count
        assert db.scalar(select(func.count()).select_from(WorkOrder)) == order_count

    engine.dispose()
