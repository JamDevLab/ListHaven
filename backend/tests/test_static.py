"""The container serves the built frontend from the same app as the API."""

from fastapi.testclient import TestClient

from listhaven.app import create_app


def test_serves_the_frontend_next_to_the_api(tmp_path, monkeypatch):
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<!doctype html><title>ListHaven</title>")
    (static / "sw.js").write_text("// service worker")
    monkeypatch.setenv("LISTHAVEN_STATIC", str(static))
    client = TestClient(create_app(str(tmp_path / "db.sqlite")))

    assert client.get("/").text == "<!doctype html><title>ListHaven</title>"
    # The service worker must never be cached by the browser, or app updates would not arrive.
    assert client.get("/sw.js").headers["cache-control"] == "no-cache"
    assert client.get("/api/v1/health").json()["status"] == "ok"
    assert client.get("/api/v1/nope").status_code == 404
    assert client.get("/api/openapi.json").json()["info"]["title"] == "ListHaven"  # the mount at "/" does not shadow it
    assert "script-src" not in (csp := client.get("/").headers["content-security-policy"]) and csp.startswith("default-src 'self'")


def test_without_a_frontend_only_the_api_is_served(tmp_path, monkeypatch):
    monkeypatch.delenv("LISTHAVEN_STATIC", raising=False)
    client = TestClient(create_app(str(tmp_path / "db.sqlite")))
    assert client.get("/").status_code == 404
