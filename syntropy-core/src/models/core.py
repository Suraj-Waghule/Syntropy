"""SQLModel ORM models for Syntropy.

Tables
------
files               – every uploaded document and its processing status
entity_definitions  – user-defined extraction schemas (one per tenant+name)
entities            – extracted records produced by the worker
"""

from datetime import datetime, timezone
from enum import Enum
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy import Column, Index, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


def _utcnow() -> datetime:
    """Return the current UTC time as a timezone-aware datetime."""
    return datetime.now(timezone.utc)


class FileStatus(str, Enum):
    """Lifecycle states for an uploaded file."""

    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    FAILED_NO_SCHEMA = "FAILED_NO_SCHEMA"


class FileRegistry(SQLModel, table=True):
    """Tracks every uploaded file and its processing lifecycle."""

    __tablename__ = "files"

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    tenant_id: str = Field(index=True)
    filename: str
    source_path: str
    status: str = Field(default=FileStatus.PENDING, index=True)
    created_at: datetime = Field(default_factory=_utcnow)
    updated_at: datetime = Field(default_factory=_utcnow)


class EntityDefinition(SQLModel, table=True):
    """User-defined extraction schema; unique per (tenant_id, name)."""

    __tablename__ = "entity_definitions"
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="uq_entity_definition_tenant_name"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    tenant_id: str = Field(index=True)
    name: str
    schema_config: dict = Field(default_factory=dict, sa_column=Column(JSONB))


class Entity(SQLModel, table=True):
    """A single extracted record produced by the worker."""

    __tablename__ = "entities"
    __table_args__ = (
        Index("ix_entity_tenant_definition", "tenant_id", "definition_id"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    definition_id: UUID = Field(foreign_key="entity_definitions.id")
    tenant_id: str = Field(index=True)
    file_id: Optional[UUID] = Field(default=None, foreign_key="files.id")
    data: dict = Field(default_factory=dict, sa_column=Column(JSONB))
    created_at: datetime = Field(default_factory=_utcnow)

