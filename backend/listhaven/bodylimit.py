"""Caps the request body on every path, before any handler or sign-in check buffers it."""

from fastapi import HTTPException
from starlette.responses import Response

MAX_BODY_BYTES = 2 * 1024 * 1024


class BodyLimit:
    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length", b"0")
        if length.isdigit() and int(length) > MAX_BODY_BYTES:
            return await Response("request too large", 413)(scope, receive, send)
        size = 0

        async def counted():  # a chunked upload has no Content-Length
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_BODY_BYTES:
                raise HTTPException(413, "request too large")
            return message

        await self.app(scope, counted, send)
