from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.security import (
    constant_time_equals,
    generate_opaque_token,
    generate_otp_code,
    hash_opaque_token,
    hash_otp_code,
    hash_password,
    needs_password_rehash,
    normalize_email,
    utc_now,
    verify_dummy_password,
    verify_password,
)
from app.models.sqlalchemy_models import (
    AuthSession,
    EmailOtp,
    PasswordResetToken,
    User,
    Workspace,
    WorkspaceMember,
)
from app.services.auth_service import AuthServiceError, SessionIssueResult, _slugify
from app.services.email_service import EmailService


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "is_active": bool(user.is_active),
        "is_email_verified": bool(user.is_email_verified),
        "created_at": _ensure_utc(user.created_at).isoformat(),
        "updated_at": _ensure_utc(user.updated_at).isoformat(),
    }


class PostgresDatabase:
    """SQLAlchemy 2.0 engine/session manager for PostgreSQL (or SQLAlchemy DSN)."""

    def __init__(self, database_url: str) -> None:
        self.database_url = database_url
        self.engine = create_engine(database_url, pool_pre_ping=True, future=True)
        self.session_factory = sessionmaker(
            bind=self.engine, autoflush=False, autocommit=False, expire_on_commit=False
        )

    def session(self) -> Session:
        return self.session_factory()

    def ping(self) -> bool:
        with self.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True

    def dispose(self) -> None:
        self.engine.dispose()


class SqlAlchemyAuthService:
    """
    PostgreSQL / SQLAlchemy 2.0 implementation matching the exact contract of `AuthService`.
    Uses the ORM models in `app/models/sqlalchemy_models.py` directly.
    """

    def __init__(
        self, db: PostgresDatabase, settings: Settings, email_service: EmailService
    ) -> None:
        self.db = db
        self.settings = settings
        self.email_service = email_service

    def _list_workspaces(self, session: Session, user_id: str) -> list[dict]:
        rows = session.execute(
            select(
                Workspace.id,
                Workspace.name,
                Workspace.slug,
                Workspace.plan,
                WorkspaceMember.role,
            )
            .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
            .where(WorkspaceMember.user_id == user_id)
            .order_by(Workspace.created_at.asc())
        ).all()
        return [
            {
                "id": row.id,
                "name": row.name,
                "slug": row.slug,
                "plan": row.plan,
                "role": row.role,
            }
            for row in rows
        ]

    def _issue_otp(self, session: Session, *, user_id: str, email: str) -> str:
        now = utc_now()
        session.execute(
            update(EmailOtp)
            .where(EmailOtp.user_id == user_id, EmailOtp.used_at.is_(None))
            .values(used_at=now)
        )
        code = generate_otp_code()
        otp = EmailOtp(
            id=str(uuid.uuid4()),
            user_id=user_id,
            email=email,
            code_hash=hash_otp_code(code, self.settings.auth_secret_key, user_id),
            attempts=0,
            expires_at=now + timedelta(minutes=self.settings.otp_ttl_minutes),
            used_at=None,
            created_at=now,
        )
        session.add(otp)
        return code

    def register(
        self,
        *,
        full_name: str,
        email: str,
        password: str,
        confirm_password: str,
    ) -> dict:
        if password != confirm_password:
            raise AuthServiceError("Passwords do not match.", 400)

        normalized_email = normalize_email(email)
        now = utc_now()
        with self.db.session() as session:
            existing = session.scalar(select(User.id).where(User.email == normalized_email))
            if existing is not None:
                raise AuthServiceError(
                    "An account with this email address already exists.", 409
                )

            user_id = str(uuid.uuid4())
            workspace_id = str(uuid.uuid4())
            first_name = full_name.split()[0]
            workspace_name = f"{first_name}'s Workspace"

            session.add(
                User(
                    id=user_id,
                    full_name=full_name,
                    email=normalized_email,
                    password_hash=hash_password(password),
                    is_active=True,
                    is_email_verified=False,
                    created_at=now,
                    updated_at=now,
                )
            )
            session.add(
                Workspace(
                    id=workspace_id,
                    name=workspace_name,
                    slug=_slugify(workspace_name),
                    plan="Free workspace",
                    created_by_user_id=user_id,
                    created_at=now,
                    updated_at=now,
                )
            )
            session.add(
                WorkspaceMember(
                    id=str(uuid.uuid4()),
                    workspace_id=workspace_id,
                    user_id=user_id,
                    role="owner",
                    created_at=now,
                )
            )
            session.flush()
            otp_code = self._issue_otp(session, user_id=user_id, email=normalized_email)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise AuthServiceError(
                    "An account with this email address already exists.", 409
                ) from exc

        delivery = self.email_service.send_verification_otp(
            normalized_email, full_name, otp_code
        )
        return {
            "message": (
                "Account created. Please enter the 6-digit verification code sent to your email."
                if delivery == "sent"
                else "Account created. Email delivery is not configured in this environment yet — contact your administrator or check local dev logs."
            ),
            "email_delivery": delivery,
            "requires_verification": True,
            "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
        }

    def verify_email(self, *, email: str, code: str) -> dict:
        normalized_email = normalize_email(email)
        with self.db.session() as session:
            user = session.scalar(select(User).where(User.email == normalized_email))
            if user is None:
                raise AuthServiceError("Invalid or expired verification code.", 400)
            if user.is_email_verified:
                return {"message": "Email address is already verified."}

            otp_row = session.scalar(
                select(EmailOtp)
                .where(EmailOtp.user_id == user.id, EmailOtp.used_at.is_(None))
                .order_by(EmailOtp.created_at.desc())
                .limit(1)
            )
            if otp_row is None:
                raise AuthServiceError("Invalid or expired verification code.", 400)

            now = utc_now()
            if now >= _ensure_utc(otp_row.expires_at):
                otp_row.used_at = now
                session.commit()
                raise AuthServiceError(
                    "Verification code has expired. Please request a new code.", 400
                )

            if otp_row.attempts >= self.settings.otp_max_attempts:
                otp_row.used_at = now
                session.commit()
                raise AuthServiceError(
                    "Too many invalid attempts. Please request a new code.", 429
                )

            expected_hash = hash_otp_code(
                code.strip(), self.settings.auth_secret_key, user.id
            )
            if not constant_time_equals(expected_hash, otp_row.code_hash):
                otp_row.attempts += 1
                session.commit()
                raise AuthServiceError("Invalid or expired verification code.", 400)

            otp_row.used_at = now
            user.is_email_verified = True
            user.updated_at = now
            session.commit()
            return {"message": "Email verified successfully. You can now sign in."}

    def resend_otp(self, *, email: str) -> dict:
        normalized_email = normalize_email(email)
        generic_msg = (
            "If an unverified account matches that email, a new verification code has been generated."
        )
        otp_code: str | None = None
        full_name = ""
        with self.db.session() as session:
            user = session.scalar(select(User).where(User.email == normalized_email))
            if user is None or user.is_email_verified:
                return {
                    "message": generic_msg,
                    "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
                }

            latest_created = session.scalar(
                select(EmailOtp.created_at)
                .where(EmailOtp.user_id == user.id)
                .order_by(EmailOtp.created_at.desc())
                .limit(1)
            )
            if latest_created is not None:
                elapsed = (utc_now() - _ensure_utc(latest_created)).total_seconds()
                if elapsed < self.settings.otp_resend_cooldown_seconds:
                    remaining = max(
                        1, int(self.settings.otp_resend_cooldown_seconds - elapsed)
                    )
                    raise AuthServiceError(
                        f"Please wait {remaining} seconds before requesting another code.",
                        429,
                    )

            otp_code = self._issue_otp(session, user_id=user.id, email=normalized_email)
            full_name = user.full_name
            session.commit()

        if otp_code is not None:
            self.email_service.send_verification_otp(
                normalized_email, full_name, otp_code
            )
        return {
            "message": generic_msg,
            "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
        }

    def login(
        self,
        *,
        email: str,
        password: str,
        remember_me: bool = False,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> SessionIssueResult:
        normalized_email = normalize_email(email)
        generic_error = AuthServiceError("Incorrect email or password.", 401)
        with self.db.session() as session:
            user = session.scalar(select(User).where(User.email == normalized_email))
            if user is None:
                verify_dummy_password(password)
                raise generic_error

            if not verify_password(password, user.password_hash):
                raise generic_error

            if not user.is_active:
                raise AuthServiceError(
                    "Your account has been deactivated. Contact support.", 403
                )

            if not user.is_email_verified:
                raise AuthServiceError(
                    "Please verify your email address before signing in.", 403
                )

            now = utc_now()
            if needs_password_rehash(user.password_hash):
                user.password_hash = hash_password(password)
                user.updated_at = now

            raw_token = generate_opaque_token()
            token_hash = hash_opaque_token(raw_token)
            if remember_me:
                expires_at = now + timedelta(days=self.settings.session_remember_ttl_days)
                max_age = self.settings.session_remember_ttl_days * 86400
            else:
                expires_at = now + timedelta(hours=self.settings.session_ttl_hours)
                max_age = self.settings.session_ttl_hours * 3600

            session.add(
                AuthSession(
                    id=str(uuid.uuid4()),
                    user_id=user.id,
                    token_hash=token_hash,
                    remember_me=bool(remember_me),
                    expires_at=expires_at,
                    revoked_at=None,
                    user_agent=(user_agent or "")[:255],
                    ip_address=(ip_address or "")[:64],
                    created_at=now,
                )
            )
            workspaces = self._list_workspaces(session, user.id)
            serialized_user = _serialize_user(user)
            session.commit()
            return SessionIssueResult(
                raw_token=raw_token,
                max_age_seconds=max_age,
                user=serialized_user,
                workspaces=workspaces,
            )

    def get_session_context(self, raw_token: str | None) -> dict | None:
        if not raw_token:
            return None
        token_hash = hash_opaque_token(raw_token)
        with self.db.session() as session:
            row = session.execute(
                select(AuthSession, User)
                .join(User, User.id == AuthSession.user_id)
                .where(AuthSession.token_hash == token_hash)
            ).first()
            if row is None:
                return None
            auth_session, user = row
            if auth_session.revoked_at is not None:
                return None
            if utc_now() >= _ensure_utc(auth_session.expires_at):
                return None
            if not user.is_active or not user.is_email_verified:
                return None
            workspaces = self._list_workspaces(session, user.id)
            return {
                "session_id": auth_session.id,
                "user": _serialize_user(user),
                "workspaces": workspaces,
            }

    def logout(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        token_hash = hash_opaque_token(raw_token)
        with self.db.session() as session:
            session.execute(
                update(AuthSession)
                .where(AuthSession.token_hash == token_hash, AuthSession.revoked_at.is_(None))
                .values(revoked_at=utc_now())
            )
            session.commit()

    def forgot_password(self, *, email: str) -> dict:
        normalized_email = normalize_email(email)
        generic_msg = (
            "If an account with that email exists, we have sent instructions to reset your password."
        )
        raw_reset_token: str | None = None
        full_name = ""
        with self.db.session() as session:
            user = session.scalar(
                select(User).where(User.email == normalized_email, User.is_active.is_(True))
            )
            if user is None:
                return {"message": generic_msg}

            now = utc_now()
            session.execute(
                update(PasswordResetToken)
                .where(
                    PasswordResetToken.user_id == user.id,
                    PasswordResetToken.used_at.is_(None),
                )
                .values(used_at=now)
            )
            raw_reset_token = generate_opaque_token()
            session.add(
                PasswordResetToken(
                    id=str(uuid.uuid4()),
                    user_id=user.id,
                    token_hash=hash_opaque_token(raw_reset_token),
                    expires_at=now + timedelta(minutes=self.settings.reset_token_ttl_minutes),
                    used_at=None,
                    created_at=now,
                )
            )
            full_name = user.full_name
            session.commit()

        reset_url = f"{self.settings.frontend_url}/reset-password?token={raw_reset_token}"
        self.email_service.send_password_reset(normalized_email, full_name, reset_url)
        return {"message": generic_msg}

    def reset_password(
        self,
        *,
        token: str,
        new_password: str,
        confirm_password: str,
    ) -> dict:
        if new_password != confirm_password:
            raise AuthServiceError("Passwords do not match.", 400)

        token_hash = hash_opaque_token(token.strip())
        with self.db.session() as session:
            row = session.scalar(
                select(PasswordResetToken).where(
                    PasswordResetToken.token_hash == token_hash
                )
            )
            if row is None or row.used_at is not None:
                raise AuthServiceError("Invalid or expired password reset link.", 400)

            now = utc_now()
            if now >= _ensure_utc(row.expires_at):
                row.used_at = now
                session.commit()
                raise AuthServiceError(
                    "Password reset link has expired. Please request a new one.", 400
                )

            user = session.get(User, row.user_id)
            if user is None:
                raise AuthServiceError("Invalid or expired password reset link.", 400)

            user.password_hash = hash_password(new_password)
            user.updated_at = now
            row.used_at = now
            session.execute(
                update(AuthSession)
                .where(AuthSession.user_id == row.user_id, AuthSession.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            session.commit()
            return {
                "message": "Password reset successfully. Please sign in with your new password."
            }

    def user_has_workspace_access(self, *, user_id: str, workspace_id: str) -> dict | None:
        with self.db.session() as session:
            row = session.execute(
                select(
                    Workspace.id,
                    Workspace.name,
                    Workspace.slug,
                    Workspace.plan,
                    WorkspaceMember.role,
                )
                .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
                .where(
                    WorkspaceMember.user_id == user_id, Workspace.id == workspace_id
                )
            ).first()
            if row is None:
                return None
            return {
                "id": row.id,
                "name": row.name,
                "slug": row.slug,
                "plan": row.plan,
                "role": row.role,
            }
