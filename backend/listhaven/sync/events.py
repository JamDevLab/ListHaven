"""Live sync: an in-process hub and the SSE stream (spec: "Live sync (SSE)")."""

import asyncio
import sqlite3
import threading
from collections import defaultdict

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from listhaven.auth import current_user
from listhaven.deps import get_db
from listhaven.sync.store import pull_changes

HEARTBEAT_SECONDS = 25  # tests patch this


class Hub:
    # shortcut: one server process only (one uvicorn worker); several workers would need a shared channel.
    def __init__(self) -> None:
        self._queues: dict[str, set[asyncio.Queue]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def subscribe(self, user: str) -> asyncio.Queue:
        """Call on the event loop."""
        self._loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue(maxsize=1)
        self._queues[user].add(queue)
        return queue

    def unsubscribe(self, user: str, queue: asyncio.Queue) -> None:
        self._queues[user].discard(queue)
        if not self._queues[user]:
            del self._queues[user]

    def connected(self) -> set[str]:
        return set(self._queues)

    def notify(self, users: set[str]) -> None:
        """Safe from any thread. One pending "changed" per queue is enough, so a full queue drops the signal."""
        if self._loop is None:
            return
        for user in users:
            for queue in list(self._queues.get(user, ())):
                self._loop.call_soon_threadsafe(self._put, queue)

    @staticmethod
    def _put(queue: asyncio.Queue) -> None:
        try:
            queue.put_nowait("changed")
        except asyncio.QueueFull:
            pass


def after_commit(app, db: sqlite3.Connection, user: str | None) -> None:
    """After a commit on this connection: wakes the connected users who can now pull a new row and hands exactly
    the rows it wrote to the add-ons and the messages for other members (someone else may have committed in between)."""
    if not db.written:
        return
    seqs, db.written = db.written, []
    hub: Hub = app.state.hub
    if hub.connected():
        hub.notify({u for u in hub.connected() if pull_changes(db, u, seqs[0] - 1, 1)[0]})
    app.state.news.note(db, seqs, user, app.state.now())
    app.state.addons.dispatch(db, seqs, user)


def notify_changes(request: Request, db: sqlite3.Connection = Depends(get_db)):
    """Dependency for writing endpoints: runs `after_commit` once they have committed.

    Runs on the request's DB connection (get_db closes after this). An exception in the endpoint skips it.
    """
    yield
    after_commit(request.app, db, getattr(request.state, "user_id", None))


router = APIRouter(prefix="/sync")


@router.get("/events")
async def events(request: Request, user: str = Depends(current_user)) -> StreamingResponse:
    hub: Hub = request.app.state.hub
    stop: threading.Event = request.app.state.events_stop
    queue = hub.subscribe(user)

    async def stream():
        try:
            yield ": connected\n\n"
            while not stop.is_set() and not await request.is_disconnected():
                try:
                    await asyncio.wait_for(queue.get(), HEARTBEAT_SECONDS)
                    yield "event: changed\ndata: \n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            hub.unsubscribe(user, queue)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    )
