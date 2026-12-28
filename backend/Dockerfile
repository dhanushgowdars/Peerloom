# Build from the root of the repository: docker build -f backend/Dockerfile .
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY frontend ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /srv
RUN pip install --no-cache-dir uv==0.11.32
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY backend ./
COPY --from=web /web/dist ./web
ENV PATH="/srv/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PEERLOOM_WEB_DIR=/srv/web
RUN useradd --system peerloom
USER peerloom
EXPOSE 8000
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0"]
