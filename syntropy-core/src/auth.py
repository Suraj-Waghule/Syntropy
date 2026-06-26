"""API key authentication dependency."""

import os

from fastapi import HTTPException, Security, status
from fastapi.security.api_key import APIKeyHeader

_API_SECRET_KEY = os.getenv("API_SECRET_KEY")
if not _API_SECRET_KEY:
    raise RuntimeError("API_SECRET_KEY environment variable is not set. Check your .env file.")

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=True)


def require_api_key(key: str = Security(_api_key_header)) -> str:
    """FastAPI dependency that validates the X-API-Key request header."""
    if key != _API_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid API key.",
        )
    return key
