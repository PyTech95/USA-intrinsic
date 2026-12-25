# Review demo on one web address: the API, the client portal with the staff console, the phone
# app's browser preview and the start page for reviewers. Sample data only, kept in memory.
# Not for production: production runs the API behind nginx with a real database (docs/RUNBOOK.md).
#
# Build context: the client-platform folder.
#   docker build -f deploy/render/Dockerfile -t client-platform-demo .
#   docker run --rm -p 10000:10000 -e ENV=local -e DEMO_FIXED_CODE=<six digits> \
#     -e PORTAL_URL=http://localhost:10000 -e CORS_ORIGINS=http://localhost:10000 client-platform-demo

# ---- the portal and the staff console (static files)
FROM node:22-bookworm-slim AS portal
WORKDIR /src/portal
COPY portal/package.json portal/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY portal/ ./
RUN npm run build

# ---- the phone app's browser preview, built to live under /app
FROM node:22-bookworm-slim AS phone
WORKDIR /src/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
ENV APP_WEB_BASE=/app EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 CI=1
RUN npx expo export --platform web --output-dir dist-web

# ---- the server
FROM python:3.13-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
# Pango draws the monthly report PDF; the DejaVu fonts stand in for any sign the report's own fonts lack.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/client-platform
COPY api/requirements.txt api/requirements.txt
COPY deploy/render/requirements.txt deploy/render/requirements.txt
RUN pip install -r deploy/render/requirements.txt
COPY api/app api/app
COPY deploy/render deploy/render
COPY --from=portal /src/portal/dist portal/dist
COPY --from=phone /src/mobile/dist-web mobile/dist-web
# The build stops here if this image cannot make the monthly report, instead of a demo whose report button fails.
RUN cd api && python -c "from app.dashboard.service import to_pdf; assert to_pdf('<p>Check</p>').startswith(b'%PDF')"
RUN python deploy/render/squeeze.py portal/dist mobile/dist-web deploy/render/site

# Uploads and caches go to /data: the demo keeps nothing, so nothing needs to outlive a restart.
RUN useradd --system --no-create-home demo && mkdir -p /data/uploads /data/cache && chown -R demo /data
USER demo
ENV HOME=/data XDG_CACHE_HOME=/data/cache \
    ENV=staging DEMO_MODE=true MONGO_URL=memory:// PUSH_ENABLED=false LOCAL_STORAGE_DIR=/data/uploads
# Still to set where it runs, never here: JWT_SECRET, ENCRYPTION_KEY, DEMO_FIXED_CODE (README.md in this folder).
EXPOSE 10000
CMD ["python", "deploy/render/serve.py"]
