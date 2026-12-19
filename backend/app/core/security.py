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
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


def verify_supabase_jwt(
    token: str,
    settings: Settings,
    jwks_client: PyJWKClient | None = None,
) -> AuthenticatedUser:
    """Verify a Supabase Auth JWT and return the authenticated user identity."""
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
            claims = jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
            )
        else:
            if not settings.supabase_url and jwks_client is None:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase URL is not configured for JWKS verification.",
                )
            client = jwks_client or get_jwks_client(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            )
            signing_key = client.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
                issuer=expected_issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
            )
    except jwt.ExpiredSignatureError as exc:
        logger.info("Rejected expired JWT alg=%s kid=%s", alg, header.get("kid"))
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        ) from exc
    except jwt.PyJWKClientConnectionError as exc:
        logger.error("Failed to fetch Supabase JWKS (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach authentication signing keys.",
        ) from exc
    except jwt.PyJWKClientError as exc:
        logger.warning(
            "JWKS key lookup failed alg=%s kid=%s (%s): %s",
            alg,
            header.get("kid"),
            type(exc).__name__,
            exc,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        logger.warning(
            "JWT validation failed alg=%s kid=%s (%s): %s",
            alg,
            header.get("kid"),
            type(exc).__name__,
            exc,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc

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
    return verify_supabase_jwt(credentials.credentials, settings, jwks_client=jwks_client)
