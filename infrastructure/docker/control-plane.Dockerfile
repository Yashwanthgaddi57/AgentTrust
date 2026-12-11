# AgentTrust control plane (also used for migrations and the demo seed).
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY packages/core ./packages/core
COPY apps/control-plane ./apps/control-plane
COPY apps/gateway ./apps/gateway
COPY packages/cli ./packages/cli
COPY packages/python-sdk ./packages/python-sdk
COPY database ./database
COPY policies ./policies
COPY scripts ./scripts

RUN pip install ./packages/core ./apps/control-plane ./apps/gateway ./packages/cli alembic

EXPOSE 8000

CMD ["uvicorn", "agenttrust_control_plane.main:app", "--host", "0.0.0.0", "--port", "8000"]
