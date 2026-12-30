from __future__ import annotations

from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import Settings
from app.models.sqlalchemy_models import Base


class BusinessDatabase:
    """
    SQLAlchemy 2.0 session provider shared by all core business modules.

    - When `DATABASE_URL` is configured, reuses the existing PostgreSQL/SQLAlchemy
      engine from `app.state.db` (zero duplicated engines or connections).
    - When `DATABASE_URL` is unset (local SQLite dev mode), attaches a SQLAlchemy
      engine to the EXACT same SQLite file as `AuthService` (`AUTH_SQLITE_PATH`)
      with `PRAGMA foreign_keys = ON`, without deleting or modifying auth tables.
    """

    def __init__(self, settings: Settings, existing_engine=None) -> None:
        self._owns_engine = existing_engine is None
        if existing_engine is not None:
            self.engine = existing_engine
            self.is_sqlite = existing_engine.dialect.name == "sqlite"
        else:
            if settings.database_path == ":memory:":
                self.engine = create_engine(
                    "sqlite:///:memory:",
                    connect_args={"check_same_thread": False},
                    poolclass=StaticPool,
                    future=True,
                )
            else:
                db_path = Path(settings.database_path).resolve()
                db_path.parent.mkdir(parents=True, exist_ok=True)
                self.engine = create_engine(
                    f"sqlite:///{db_path.as_posix()}",
                    connect_args={"check_same_thread": False},
                    future=True,
                )
            self.is_sqlite = True

            @event.listens_for(self.engine, "connect")
            def _enable_sqlite_foreign_keys(dbapi_conn, _record):
                cursor = dbapi_conn.cursor()
                cursor.execute("PRAGMA foreign_keys = ON;")
                cursor.close()

        self.session_factory = sessionmaker(
            bind=self.engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
        # Ensure business tables exist safely (CREATE TABLE IF NOT EXISTS).
        # Never drops or alters existing auth tables or data.
        Base.metadata.create_all(self.engine, checkfirst=True)

    def session(self) -> Session:
        return self.session_factory()

    def dispose(self) -> None:
        if self._owns_engine:
            self.engine.dispose()
