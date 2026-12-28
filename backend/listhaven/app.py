import asyncio
import contextlib
import os
import threading
import secrets
import time
from collections.abc import Callable
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from listhaven.addons import Addons, router as addons_router
from listhaven.accounts.admin import router as admin_router
from listhaven.accounts.api import announce_setup_code, router as accounts_router
from listhaven.accounts.oidc import from_env as oidc_from_env
from listhaven.accounts.oidc_api import router as oidc_router
from listhaven.accounts.ratelimit import RateLimiter
from listhaven.accounts.store import has_password_user
from listhaven.caldav import register as register_caldav
from listhaven.bodylimit import BodyLimit
from listhaven.db import connect, migrate
from listhaven.maintenance import maintenance
from listhaven.outgoing import send_http
from listhaven.photos import router as photos_router
from listhaven.reminders.api import router as reminders_router, scheduler
from listhaven.rest.api import router as rest_router
from listhaven.sharing.api import router as sharing_router
from listhaven.sharing.news import News
from listhaven.static import Frontend
from listhaven.sync.api import router as sync_router
from listhaven.sync.events import Hub, router as events_router
from listhaven.sync.store import repair_membership_rows

try:
    VERSION = version("listhaven")
except PackageNotFoundError:
    VERSION = "0.0.0"


def create_app(db_path: str | None = None, now: Callable[[], int] | None = None) -> FastAPI:
    path = db_path or os.environ.get("LISTHAVEN_DB", "data/listhaven.db")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = connect(path)
    migrate(db)
    repair_membership_rows(db, (now or (lambda: int(time.time() * 1000)))())
    needs_setup = not has_password_user(db)
    db.close()

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI):
        # Only with the real clock: tests that inject `now` drive send_due_reminders and maintenance.run themselves.
        tasks = [asyncio.create_task(job(app)) for job in (scheduler, maintenance)] if now is None else []
        yield
        for task in tasks:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    # No docs page: FastAPI's loads its scripts from a CDN, and they would run on the address of the signed-in app.
    app = FastAPI(
        title="ListHaven", lifespan=lifespan, version=VERSION, docs_url=None, redoc_url=None, openapi_url="/api/openapi.json"
    )
    app.add_middleware(BodyLimit)
    # The Android app serves its files from https://localhost and sends a bearer token, so no credentials are needed.
    app.add_middleware(
        CORSMiddleware, allow_origins=["https://localhost"], allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type", "X-ListHaven-Token"],
    )
    app.state.db_path = path
    app.state.now = now or (lambda: int(time.time() * 1000))
    app.state.limiter = RateLimiter()
    app.state.backup_failed = False
    app.state.hub = Hub()
    app.state.news = News()
    app.state.send = send_http  # tests replace it
    app.state.events_stop = threading.Event()  # set by tests to end open streams
    # The setup code lives in memory only; a restart while still unset makes a new one.
    app.state.setup_code = secrets.token_urlsafe(12) if needs_setup else None
    # The app's policy, not a security boundary: data without an account never leaves the device anyway.
    app.state.require_login = os.environ.get("LISTHAVEN_REQUIRE_LOGIN", "").strip().lower() not in ("0", "false", "no", "off")
    app.state.open_registration = os.environ.get("LISTHAVEN_OPEN_REGISTRATION", "").strip().lower() in ("1", "true", "yes")
    app.state.oidc = oidc_from_env()
    app.state.addons = Addons(app)
    app.state.addons.load()
    if app.state.setup_code:
        announce_setup_code(app.state.setup_code)
    app.include_router(accounts_router, prefix="/api/v1")
    app.include_router(oidc_router, prefix="/api/v1")
    app.include_router(admin_router, prefix="/api/v1")
    app.include_router(sharing_router, prefix="/api/v1")
    app.include_router(reminders_router, prefix="/api/v1")
    app.include_router(addons_router, prefix="/api/v1")
    app.include_router(rest_router, prefix="/api/v1")
    app.include_router(sync_router, prefix="/api/v1")
    app.include_router(photos_router, prefix="/api/v1")
    app.include_router(events_router, prefix="/api/v1")

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok", "version": VERSION}

    register_caldav(app)

    # Mounted last, so the API routes above win; LISTHAVEN_STATIC points at frontend/dist (set in the image).
    if static := os.environ.get("LISTHAVEN_STATIC"):
        app.mount("/", Frontend(static), name="frontend")

    return app
