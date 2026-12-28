"""Serves the built frontend (frontend/dist) from the same app as the API, so one container is enough."""

from starlette.staticfiles import StaticFiles
from starlette.types import Scope


HEADERS = {
    # Svelte sets inline styles; scripts come from the build only. No frame-ancestors: a dashboard may embed the app.
    "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "object-src 'none'; base-uri 'none'; form-action 'self'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
}


class Frontend(StaticFiles):
    def __init__(self, directory: str) -> None:
        super().__init__(directory=directory, html=True)

    async def get_response(self, path: str, scope: Scope):
        response = await super().get_response(path, scope)
        # Hashed build files never change; everything else (index.html, sw.js, manifest) must be revalidated,
        # or a browser keeps an old service worker and never sees app updates.
        immutable = path.startswith("assets/")
        response.headers["cache-control"] = "public, max-age=31536000, immutable" if immutable else "no-cache"
        response.headers.update(HEADERS)
        return response
