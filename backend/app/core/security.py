import asyncio
import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

ALLOWED_JWT_ALGORITHMS = {"HS256", "ES256", "RS256"}
JWT_CLOCK_SKEW_LEEWAY_SECONDS = 180
JWKS_FETCH_TIMEOUT_SECONDS = 5
JWKS_ASYNC_WAIT_SECONDS = 6.0
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified Supabase user identity extracted solely from a validated JWT."""

    id: UUID
    email: str | None
    role: str | None
    access_token: str


@lru_cache(maxsize=4)
def get_jwks_client(jwks_url: str) -> PyJWKClient:
    """Return a cached JWKS client for asymmetric Supabase JWT verification."""
    return PyJWKClient(
        jwks_url,
        cache_keys=True,
        lifespan=3600,
        timeout=JWKS_FETCH_TIMEOUT_SECONDS,
    )


def _parse_jwt_header(token: str) -> tuple[dict, str]:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        logger.warning("JWT header parsing failed (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc

    alg = header.get("alg")
    if alg not in ALLOWED_JWT_ALGORITHMS:
        logger.warning("Rejected JWT with unsupported algorithm alg=%r", alg)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported authentication token algorithm.",
        )
    return header, str(alg)


def _resolve_jwks_client(
    settings: Settings, jwks_client: PyJWKClient | None
) -> PyJWKClient:
    if not settings.supabase_url and jwks_client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase URL is not configured for JWKS verification.",
        )
    return jwks_client or get_jwks_client(
        f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    )


def _decode_with_key(
    token: str,
    key: object,
    alg: str,
    expected_issuer: str | None,
) -> dict:
    return jwt.decode(
        token,
        key,  # type: ignore[arg-type]
        algorithms=[alg],
        audience="authenticated",
        issuer=expected_issuer,
        leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
    )


def _build_authenticated_user(claims: dict, token: str) -> AuthenticatedUser:
    sub = claims.get("sub")
    if not isinstance(sub, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing subject claim.",
        )

    try:
        user_id = UUID(sub)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token subject is not a valid UUID.",
        ) from exc

    return AuthenticatedUser(
        id=user_id,
        email=claims.get("email") if isinstance(claims.get("email"), str) else None,
        role=claims.get("role") if isinstance(claims.get("role"), str) else None,
        access_token=token,
    )


def _map_jwt_exception(exc: Exception, alg: str, header: dict) -> HTTPException:
    if isinstance(exc, jwt.ExpiredSignatureError):
        logger.info("Rejected expired JWT alg=%s kid=%s", alg, header.get("kid"))
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        )
    if isinstance(exc, jwt.PyJWKClientConnectionError | TimeoutError):
        logger.error("Failed to fetch Supabase JWKS (%s): %s", type(exc).__name__, exc)
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach authentication signing keys.",
        )
    if isinstance(exc, jwt.PyJWKClientError):
        logger.warning(
            "JWKS key lookup failed alg=%s kid=%s (%s): %s",
            alg,
            header.get("kid"),
            type(exc).__name__,
            exc,
        )
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )
    logger.warning(
        "JWT validation failed alg=%s kid=%s (%s): %s",
        alg,
        header.get("kid"),
        type(exc).__name__,
        exc,
    )
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication token.",
    )


def verify_supabase_jwt(
    token: str,
    settings: Settings,
    jwks_client: PyJWKClient | None = None,
) -> AuthenticatedUser:
    """Verify a Supabase Auth JWT synchronously and return the authenticated user identity."""
    header, alg = _parse_jwt_header(token)
    expected_issuer = (
        f"{settings.supabase_url.rstrip('/')}/auth/v1" if settings.supabase_url else None
    )

    try:
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase JWT secret is not configured.",
                )
            claims = _decode_with_key(
                token, settings.supabase_jwt_secret, "HS256", expected_issuer
            )
        else:
            client = _resolve_jwks_client(settings, jwks_client)
            signing_key = client.get_signing_key_from_jwt(token)
            claims = _decode_with_key(token, signing_key.key, alg, expected_issuer)
    except HTTPException:
        raise
    except (jwt.PyJWKClientError, jwt.InvalidTokenError) as exc:
        raise _map_jwt_exception(exc, alg, header) from exc

    return _build_authenticated_user(claims, token)


async def verify_supabase_jwt_async(
    token: str,
    settings: Settings,
    jwks_client: PyJWKClient | None = None,
) -> AuthenticatedUser:
    """Verify a Supabase Auth JWT without blocking the event loop on JWKS HTTP fetches."""
    header, alg = _parse_jwt_header(token)
    expected_issuer = (
        f"{settings.supabase_url.rstrip('/')}/auth/v1" if settings.supabase_url else None
    )

    try:
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase JWT secret is not configured.",
                )
            claims = _decode_with_key(
                token, settings.supabase_jwt_secret, "HS256", expected_issuer
            )
        else:
            client = _resolve_jwks_client(settings, jwks_client)
            signing_key = await asyncio.wait_for(
                asyncio.to_thread(client.get_signing_key_from_jwt, token),
                timeout=JWKS_ASYNC_WAIT_SECONDS,
            )
            claims = _decode_with_key(token, signing_key.key, alg, expected_issuer)
    except HTTPException:
        raise
    except (TimeoutError, jwt.PyJWKClientError, jwt.InvalidTokenError) as exc:
        raise _map_jwt_exception(exc, alg, header) from exc

    return _build_authenticated_user(claims, token)


def get_app_settings(request: Request) -> Settings:
    """Resolve active Settings from app.state or cached defaults."""
    return getattr(request.app.state, "settings", None) or get_settings()


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AuthenticatedUser:
    """FastAPI dependency enforcing valid Supabase Bearer JWT authentication."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer authentication token.",
        )

    settings = get_app_settings(request)
    jwks_client = getattr(request.app.state, "jwks_client", None)
    return await verify_supabase_jwt_async(
        credentials.credentials, settings, jwks_client=jwks_client
    )
