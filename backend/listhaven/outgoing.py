"""POST requests to addresses that users entered (ntfy, webhooks)."""

import urllib.request


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Only https addresses are accepted; following a redirect could still reach plain http inside the home network."""

    def redirect_request(self, *args) -> None:
        return None  # urllib then raises HTTPError with the 3xx status


_opener = urllib.request.build_opener(_NoRedirect)


def send_http(url: str, headers: dict[str, str], body: bytes, timeout: float = 10) -> None:
    """POSTs and raises on any answer but 2xx."""
    with _opener.open(urllib.request.Request(url, data=body, headers=headers, method="POST"), timeout=timeout):
        pass
