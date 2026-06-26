"""Syntropy Universal Engine — FastAPI application."""

import logging
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, UploadFile, status
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, SQLModel, select

from src.auth import require_api_key
from src.db import engine, get_db
from src.logging_config import configure_logging
from src.models.core import Entity, EntityDefinition, FileRegistry, FileStatus
from src.schemas import (
    EntitiesResponse,
    FileItem,
    SchemaCreateResponse,
    SchemaItem,
    UploadResponse,
)
from workers.tasks import process_document_task

configure_logging()
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
UPLOAD_DIR = Path("uploads")
STATIC_DIR = Path("static")
MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx"}


# ---------------------------------------------------------------------------
# Application lifespan
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):  # noqa: ARG001
    logger.info("Starting up Syntropy Universal Engine")
    SQLModel.metadata.create_all(engine)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    yield
    logger.info("Shutting down Syntropy Universal Engine")


app = FastAPI(title="Syntropy Universal Engine", lifespan=lifespan)


# ---------------------------------------------------------------------------
# Middleware — request/response logging
# ---------------------------------------------------------------------------
@app.middleware("http")
async def log_requests(request: Request, call_next: Any) -> Any:
    start = time.monotonic()
    response = await call_next(request)
    duration_ms = (time.monotonic() - start) * 1000
    logger.info(
        "%s %s → %s (%.1f ms)",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _safe_filename(original: str) -> str:
    """Return a UUID-prefixed filename to prevent path traversal attacks."""
    suffix = Path(original).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"File type '{suffix}' is not supported. Allowed: {sorted(ALLOWED_EXTENSIONS)}",
        )
    return f"{uuid.uuid4().hex}{suffix}"


# ---------------------------------------------------------------------------
# Routes — Schemas
# ---------------------------------------------------------------------------
@app.post(
    "/v1/schema/create",
    response_model=SchemaCreateResponse,
    dependencies=[Depends(require_api_key)],
    summary="Register a new extraction schema for a tenant",
)
def create_schema(
    name: str,
    schema_config: dict,
    tenant_id: str,
    db: Session = Depends(get_db),
) -> SchemaCreateResponse:
    if not name or not name.isidentifier():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="'name' must be a valid identifier (letters, digits, underscores only).",
        )
    logger.info("Creating schema '%s' for tenant '%s'", name, tenant_id)
    definition = EntityDefinition(tenant_id=tenant_id, name=name, schema_config=schema_config)
    db.add(definition)
    db.commit()
    logger.info("Schema '%s' created with id=%s", name, definition.id)
    return SchemaCreateResponse(status="success", definition_id=definition.id)


@app.get(
    "/v1/schemas",
    response_model=list[SchemaItem],
    dependencies=[Depends(require_api_key)],
    summary="List all extraction schemas for a tenant",
)
def list_schemas(tenant_id: str, db: Session = Depends(get_db)) -> list[SchemaItem]:
    definitions = db.exec(
        select(EntityDefinition).where(EntityDefinition.tenant_id == tenant_id)
    ).all()
    return [
        SchemaItem(id=d.id, name=d.name, schema_config=d.schema_config)
        for d in definitions
    ]


# ---------------------------------------------------------------------------
# Routes — Files
# ---------------------------------------------------------------------------
@app.post(
    "/v1/upload",
    response_model=UploadResponse,
    dependencies=[Depends(require_api_key)],
    summary="Upload a document for async data extraction",
)
async def upload_file(
    file: UploadFile,
    tenant_id: str,
    db: Session = Depends(get_db),
) -> UploadResponse:
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Content type '{file.content_type}' is not supported.",
        )

    safe_name = _safe_filename(file.filename or "upload")
    file_path = UPLOAD_DIR / safe_name

    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit.",
        )

    file_path.write_bytes(contents)
    logger.info(
        "Saved upload '%s' → '%s' (%d bytes) for tenant '%s'",
        file.filename,
        file_path,
        len(contents),
        tenant_id,
    )

    new_file = FileRegistry(
        tenant_id=tenant_id,
        filename=file.filename,
        source_path=str(file_path),
    )
    db.add(new_file)
    db.commit()
    db.refresh(new_file)

    process_document_task.delay(str(new_file.id))
    logger.info("Dispatched process_document_task for file_id=%s", new_file.id)
    return UploadResponse(status="processing_started", file_id=new_file.id)


@app.get(
    "/v1/files",
    response_model=list[FileItem],
    dependencies=[Depends(require_api_key)],
    summary="List recent uploaded files and their processing status",
)
def list_files(tenant_id: str, db: Session = Depends(get_db)) -> list[FileItem]:
    files = db.exec(
        select(FileRegistry)
        .where(FileRegistry.tenant_id == tenant_id)
        .order_by(FileRegistry.created_at.desc())
        .limit(50)
    ).all()
    return [
        FileItem(id=f.id, filename=f.filename, status=f.status, created_at=f.created_at)
        for f in files
    ]


# ---------------------------------------------------------------------------
# Routes — Records
# ---------------------------------------------------------------------------
@app.get(
    "/v1/data/{entity_name}",
    response_model=EntitiesResponse,
    dependencies=[Depends(require_api_key)],
    summary="Retrieve all extracted records for a given schema",
)
def get_entities(
    entity_name: str,
    tenant_id: str,
    db: Session = Depends(get_db),
) -> EntitiesResponse:
    definition = db.exec(
        select(EntityDefinition).where(
            EntityDefinition.name == entity_name,
            EntityDefinition.tenant_id == tenant_id,
        )
    ).first()
    if not definition:
        logger.warning("Schema '%s' not found for tenant '%s'", entity_name, tenant_id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schema not found.")
    entities = db.exec(
        select(Entity).where(Entity.definition_id == definition.id)
    ).all()
    logger.info(
        "Returning %d records for schema '%s' tenant '%s'",
        len(entities),
        entity_name,
        tenant_id,
    )
    return EntitiesResponse(
        entity_type=entity_name,
        records=[e.data for e in entities],
    )


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/healthz", include_in_schema=False)
def health_check() -> dict:
    """Liveness probe — no auth required."""
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Static files — mounted LAST so API routes always take priority
# html=True enables SPA fallback (any unknown path → index.html)
# ---------------------------------------------------------------------------
if STATIC_DIR.exists():
    app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")
