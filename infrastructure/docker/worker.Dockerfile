# AgentTrust background worker.
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY packages/core ./packages/core
COPY apps/worker ./apps/worker

RUN pip install ./packages/core ./apps/worker

RUN useradd --create-home --uid 10002 agenttrust
USER agenttrust

CMD ["python", "-m", "agenttrust_worker.main"]
