FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
RUN pip install --no-cache-dir uv
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-cache
COPY app/ app/
COPY data/ data/
COPY --from=web /web/dist web/dist
RUN useradd app
USER app
ENV PATH="/srv/.venv/bin:$PATH" PYTHONUNBUFFERED=1
# Loading the menu again is safe, so every start also applies new tables.
CMD python -m app.ingest && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*' --timeout-keep-alive 75 --no-access-log
