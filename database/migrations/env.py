from __future__ import annotations

import os
import sys
from logging.config import fileConfig
from pathlib import Path

from alembic import context
from sqlalchemy import create_engine, pool

# Make the repository importable when Alembic is run from database/.
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "packages" / "core"))

from agenttrust.core.config import get_settings  # noqa: E402
from agenttrust.core.db import Base  # noqa: E402
import agenttrust.core.models  # noqa: E402,F401  (register models)

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

database_url = os.getenv("DATABASE_URL", get_settings().database_url)
config.set_main_option("sqlalchemy.url", database_url)


def _sync_url(url: str) -> str:
    """Alembic runs a synchronous engine; map async drivers to their sync twin."""
    return (
        url.replace("+aiosqlite", "+pysqlite")
        .replace("+asyncpg", "+psycopg")
        .replace("+psycopg_async", "+psycopg")
    )

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(_sync_url(database_url), poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
