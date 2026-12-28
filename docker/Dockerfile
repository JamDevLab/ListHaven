# ListHaven in one container: the FastAPI backend also serves the built web app.
# Build from the repository root: docker build -f docker/Dockerfile -t listhaven .

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.15-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    LISTHAVEN_DB=/data/listhaven.db \
    LISTHAVEN_STATIC=/app/static \
    FORWARDED_ALLOW_IPS=127.0.0.1,172.16.0.0/12
WORKDIR /app
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/pyproject.toml backend/
COPY backend/listhaven backend/listhaven
COPY addons/listhaven-webhook addons/listhaven-webhook
# The example Webhook add-on is installed too; add-ons are found through their entry point.
# --no-deps: only the pinned packages above, the same in every build.
RUN pip install --no-cache-dir --no-deps ./backend ./addons/listhaven-webhook && rm -rf backend addons
COPY --from=frontend /src/frontend/dist static
RUN useradd --system --uid 10001 --no-create-home listhaven && mkdir /data && chown listhaven /data
USER listhaven
VOLUME /data
EXPOSE 8000
HEALTHCHECK CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health')"
# No access log: invite tokens are part of a URL path. --proxy-headers takes the client IP from Caddy
# (FORWARDED_ALLOW_IPS), so the login rate limit counts real clients, not the proxy.
# Open live-sync streams never end by themselves: without a timeout, a stop would wait until Docker kills the server.
CMD ["uvicorn", "--factory", "listhaven.app:create_app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-access-log", "--timeout-graceful-shutdown", "3"]
