"""Celery task: convert an uploaded document and extract structured data via Gemini."""

import logging
import os
from pathlib import Path
from typing import Any

from datetime import datetime, timezone
import instructor
from google import genai
from google.genai import errors as genai_errors
from celery.exceptions import SoftTimeLimitExceeded
from pydantic import BaseModel, create_model, Field
from docling.document_converter import DocumentConverter
from sqlmodel import Session, select

from src.db import engine
from src.logging_config import configure_logging
from src.models.core import EntityDefinition, Entity, FileRegistry, FileStatus
from workers.celery_app import celery_app

configure_logging()
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Module-level singletons (initialised once per worker process)
# ---------------------------------------------------------------------------
_GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not _GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY environment variable is not set. Check your .env file.")

_gemini_client = instructor.from_genai(
    client=genai.Client(api_key=_GEMINI_API_KEY),
    model="gemini-2.0-flash",
)
_doc_converter = DocumentConverter()

# Cache of definition_id → dynamic Pydantic model (avoids rebuilding on every task)
_schema_cache: dict[str, type[BaseModel]] = {}

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_or_build_schema(definition: EntityDefinition) -> type[BaseModel]:
    """Return a cached Pydantic model for the given definition, building it if needed."""
    key = str(definition.id)
    if key not in _schema_cache:
        fields: dict[str, Any] = {
            field_name: (str | None, Field(description=field_desc))
            for field_name, field_desc in definition.schema_config.items()
        }
        _schema_cache[key] = create_model(f"{definition.name}_Schema", **fields)
        logger.debug("Built and cached dynamic schema for definition_id=%s", key)
    return _schema_cache[key]


def _extract_text(source_path: str) -> str:
    """Convert a file to plain text/markdown, using Docling for binary formats."""
    ext = Path(source_path).suffix.lower()
    if ext in {".txt", ".md"}:
        with open(source_path, "r", encoding="utf-8") as f:
            return f.read()
    logger.debug("Running Docling conversion on '%s'", source_path)
    result = _doc_converter.convert(source_path)
    return result.document.export_to_markdown()


def _update_file_status(db: Session, file_record: FileRegistry, status: str) -> None:
    file_record.status = status
    file_record.updated_at = datetime.now(timezone.utc)
    db.commit()


# ---------------------------------------------------------------------------
# Task
# ---------------------------------------------------------------------------

@celery_app.task(bind=True, max_retries=3)
def process_document_task(self, file_id: str) -> str:
    """Extract structured data from an uploaded document using Gemini.

    Retries up to 3 times with exponential backoff for transient failures.
    Non-retryable errors (bad API key, missing schema) fail immediately.
    """
    logger.info("Starting processing for file_id=%s (attempt %d)", file_id, self.request.retries + 1)

    with Session(engine) as db:
        file_record = db.get(FileRegistry, file_id)
        if not file_record:
            logger.error("file_id=%s not found in database — skipping", file_id)
            return f"File {file_id} not found"

        _update_file_status(db, file_record, FileStatus.PROCESSING)

        try:
            markdown_text = _extract_text(file_record.source_path)
            logger.info("Extracted %d chars of text from file_id=%s", len(markdown_text), file_id)

            definition = db.exec(
                select(EntityDefinition).where(
                    EntityDefinition.tenant_id == file_record.tenant_id
                )
            ).first()
            if not definition:
                logger.error(
                    "No schema found for tenant_id=%s (file_id=%s) — failing permanently",
                    file_record.tenant_id,
                    file_id,
                )
                _update_file_status(db, file_record, FileStatus.FAILED_NO_SCHEMA)
                return "Failed: no schema defined for this tenant."

            DynamicSchema = _get_or_build_schema(definition)

            logger.info(
                "Calling Gemini for file_id=%s using schema '%s'", file_id, definition.name
            )
            extraction = _gemini_client.messages.create(
                response_model=DynamicSchema,
                messages=[
                    {
                        "role": "user",
                        "content": (
                            f"You are a Universal Data Extractor. "
                            f"Extract structured data for schema: {definition.name}.\n\n"
                            f"{markdown_text}"
                        ),
                    }
                ],
            )

            entity = Entity(
                definition_id=definition.id,
                tenant_id=file_record.tenant_id,
                file_id=file_record.id,
                data=extraction.model_dump(),
            )
            db.add(entity)
            _update_file_status(db, file_record, FileStatus.COMPLETED)
            logger.info("Successfully processed file_id=%s → entity_id=%s", file_id, entity.id)
            return f"Extracted data into schema '{definition.name}'"

        except SoftTimeLimitExceeded:
            logger.error("Soft time limit exceeded for file_id=%s — marking FAILED", file_id)
            _update_file_status(db, file_record, FileStatus.FAILED)
            raise

        except (genai_errors.ClientError,) as exc:
            # ClientError covers auth failures (401/403) and rate limits (429)
            status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
            if status_code in (401, 403):
                logger.error(
                    "Non-retryable Gemini auth error for file_id=%s: %s", file_id, exc
                )
                _update_file_status(db, file_record, FileStatus.FAILED)
                raise
            # 429 rate limit or other client errors — retry with backoff
            backoff = 10 * (2 ** self.request.retries)
            logger.warning(
                "Gemini client error for file_id=%s (status=%s) — retrying in %ds",
                file_id, status_code, backoff,
            )
            _update_file_status(db, file_record, FileStatus.PENDING)
            raise self.retry(exc=exc, countdown=backoff)

        except genai_errors.ServerError as exc:
            backoff = 10 * (2 ** self.request.retries)
            logger.warning(
                "Gemini server error for file_id=%s — retrying in %ds", file_id, backoff
            )
            _update_file_status(db, file_record, FileStatus.PENDING)
            raise self.retry(exc=exc, countdown=backoff)

        except Exception as exc:
            backoff = 10 * (2 ** self.request.retries)
            logger.exception(
                "Unexpected error processing file_id=%s — retrying in %ds", file_id, backoff
            )
            _update_file_status(db, file_record, FileStatus.PENDING)
            raise self.retry(exc=exc, countdown=backoff)
