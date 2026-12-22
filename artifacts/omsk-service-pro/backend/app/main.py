from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.sessions import SessionMiddleware

from .config import IS_PRODUCTION, session_secret, validate_production_config
from .database import Base, SessionLocal, database_is_ready, engine
from .models import TeamMember
from .routes import router


logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("omskservice")


class SPAStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as error:
            if error.status_code == 404 and not path.startswith(("api/", "health")):
                return await super().get_response("index.html", scope)
            raise


def _initialize_database(*, seed_if_empty: bool = False) -> None:
    Base.metadata.create_all(bind=engine)
    should_seed = seed_if_empty or os.environ.get("OSP_SEED_DEMO", "true").lower() == "true"
    if should_seed:
        from .seed import seed_demo

        with SessionLocal() as db:
            if seed_if_empty and db.scalar(select(TeamMember.id).limit(1)) is not None:
                logger.info("Production seed skipped because team members already exist.")
                return
            seed_demo(db)


def _auto_seed_production_database() -> None:
    if IS_PRODUCTION and os.environ.get("OSP_AUTO_SEED", "false").lower() == "true":
        _initialize_database(seed_if_empty=True)


@asynccontextmanager
async def lifespan(_: FastAPI):
    validate_production_config()
    if not IS_PRODUCTION and os.environ.get("OSP_INIT_DB", "true").lower() == "true":
        _initialize_database()
    else:
        _auto_seed_production_database()
    yield


app = FastAPI(
    title="ОмскСервис Про API",
    version="1.0.0",
    docs_url="/api/omskservice/docs",
    openapi_url="/api/omskservice/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    SessionMiddleware,
    secret_key=session_secret(),
    session_cookie="osp_session",
    max_age=60 * 60 * 10,
    same_site="lax",
    https_only=IS_PRODUCTION,
)
app.include_router(router)


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(_: Request, error: StarletteHTTPException) -> JSONResponse:
    message = error.detail if isinstance(error.detail, str) else "Запрос не выполнен."
    return JSONResponse(status_code=error.status_code, content={"error": message}, headers=error.headers)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    issues = [
        f"{'.'.join(str(part) for part in issue.get('loc', []) if part != 'body')}: {issue['msg']}"
        for issue in error.errors()
    ]
    message = "Проверьте введённые данные."
    if issues:
        message += " " + "; ".join(issues[:5])
    return JSONResponse(status_code=400, content={"error": message})


@app.get("/health", include_in_schema=False)
def root_health() -> dict[str, str]:
    if not database_is_ready():
        raise HTTPException(status_code=503, detail="База данных недоступна.")
    return {"status": "ok"}


static_dir_value = os.environ.get("STATIC_DIR")
if static_dir_value:
    static_dir = Path(static_dir_value).resolve()
    if not (static_dir / "index.html").is_file():
        raise RuntimeError(f"STATIC_DIR must contain index.html: {static_dir}")
    app.mount("/", SPAStaticFiles(directory=static_dir, html=True), name="omskservice-frontend")
