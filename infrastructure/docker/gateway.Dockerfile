# AgentTrust enforcement gateway. Deployed separately from the control plane so
# the enforcement path can be scaled and isolated independently.
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY packages/core ./packages/core
COPY apps/gateway ./apps/gateway

RUN pip install ./packages/core ./apps/gateway

EXPOSE 8080

RUN useradd --create-home --uid 10001 agenttrust
USER agenttrust

CMD ["uvicorn", "agenttrust_gateway.main:app", "--host", "0.0.0.0", "--port", "8080"]
