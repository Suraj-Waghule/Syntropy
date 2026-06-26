"""Pydantic response schemas for the Syntropy API.

Keeping response shapes explicit makes the auto-generated OpenAPI docs
accurate and makes it easy to evolve the API without breaking clients.
"""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel


class SchemaCreateResponse(BaseModel):
    status: str
    definition_id: UUID


class UploadResponse(BaseModel):
    status: str
    file_id: UUID


class EntitiesResponse(BaseModel):
    entity_type: str
    records: list[dict[str, Any]]


class SchemaItem(BaseModel):
    id: UUID
    name: str
    schema_config: dict[str, Any]


class FileItem(BaseModel):
    id: UUID
    filename: str
    status: str
    created_at: datetime
