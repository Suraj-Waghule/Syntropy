#!/bin/bash

# 1. Create Directory Structure
echo "Scaffolding Syntropy repository..."
mkdir -p syntropy-core/src/models
mkdir -p syntropy-core/workers
mkdir -p syntropy-core/uploads

# 2. Generate docker-compose.yml
cat << 'EOF' > syntropy-core/docker-compose.yml
version: '3.8'
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_USER: syntropy_user
      POSTGRES_PASSWORD: syntropy_password
      POSTGRES_DB: syntropy_db
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U syntropy_user -d syntropy_db"]
      interval: 5s
      timeout: 5s
      retries: 5
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
  api:
    image: python:3.11-slim
    working_dir: /app
    volumes:
      - .:/app
    command: >
      bash -c "apt-get update && apt-get install -y libgl1 libglib2.0-0 && 
      pip install --no-cache-dir -r requirements.txt && 
      uvicorn src.main:app --host 0.0.0.0 --port 8080 --reload"
    ports:
      - "8080:8080"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
    environment:
      - DATABASE_URL=postgresql://syntropy_user:syntropy_password@postgres:5432/syntropy_db
      - REDIS_URL=redis://redis:6379/0
      - OPENAI_API_KEY=${OPENAI_API_KEY:-your_api_key_here}
  worker:
    image: python:3.11-slim
    working_dir: /app
    volumes:
      - .:/app
    command: >
      bash -c "apt-get update && apt-get install -y libgl1 libglib2.0-0 && 
      pip install --no-cache-dir -r requirements.txt && 
      celery -A workers.celery_app worker --loglevel=info"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
    environment:
      - DATABASE_URL=postgresql://syntropy_user:syntropy_password@postgres:5432/syntropy_db
      - REDIS_URL=redis://redis:6379/0
      - OPENAI_API_KEY=${OPENAI_API_KEY:-your_api_key_here}
volumes:
  postgres_data:
EOF

# 3. Generate requirements.txt
cat << 'EOF' > syntropy-core/requirements.txt
fastapi>=0.109.0
uvicorn>=0.27.0
python-multipart>=0.0.9
sqlmodel>=0.0.14
psycopg2-binary>=2.9.9
alembic>=1.13.1
celery>=5.3.6
redis>=5.0.1
openai>=1.10.0
instructor>=0.5.2
pydantic>=2.6.0
docling>=2.0.0
pinecone-client>=3.0.0
fsspec>=2024.2.0
python-dotenv>=1.0.1
tenacity>=8.2.3
EOF

# 4. Generate src/models/core.py
cat << 'EOF' > syntropy-core/src/models/core.py
from datetime import datetime
from uuid import UUID, uuid4
from typing import Optional
from sqlmodel import SQLModel, Field
from sqlalchemy import Column
from sqlalchemy.dialects.postgresql import JSONB

class FileRegistry(SQLModel, table=True):
    __tablename__ = "files"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    tenant_id: str = Field(index=True)
    filename: str
    source_path: str
    status: str = Field(default="PENDING", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)

class EntityDefinition(SQLModel, table=True):
    __tablename__ = "entity_definitions"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    tenant_id: str = Field(index=True)
    name: str 
    schema_config: dict = Field(default_factory=dict, sa_column=Column(JSONB))

class Entity(SQLModel, table=True):
    __tablename__ = "entities"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    definition_id: UUID = Field(foreign_key="entity_definitions.id")
    tenant_id: str = Field(index=True)
    file_id: Optional[UUID] = Field(default=None, foreign_key="files.id")
    data: dict = Field(default_factory=dict, sa_column=Column(JSONB))
    created_at: datetime = Field(default_factory=datetime.utcnow)
EOF

# 5. Generate src/db.py
cat << 'EOF' > syntropy-core/src/db.py
import os
from sqlmodel import create_engine, Session

DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "postgresql://syntropy_user:syntropy_password@postgres:5432/syntropy_db"
)
engine = create_engine(DATABASE_URL, echo=False)

def get_db():
    with Session(engine) as session:
        yield session
EOF

# 6. Generate src/main.py
cat << 'EOF' > syntropy-core/src/main.py
import os
import shutil
from fastapi import FastAPI, UploadFile, Depends
from sqlmodel import SQLModel, Session, select
from src.db import engine, get_db
from src.models.core import FileRegistry, EntityDefinition, Entity
from workers.tasks import process_document_task

app = FastAPI(title="Syntropy Universal Engine")

@app.on_event("startup")
def on_startup():
    SQLModel.metadata.create_all(engine)

@app.post("/v1/schema/create")
def create_schema(name: str, schema_config: dict, tenant_id: str = "tenant_001", db: Session = Depends(get_db)):
    definition = EntityDefinition(tenant_id=tenant_id, name=name, schema_config=schema_config)
    db.add(definition)
    db.commit()
    return {"status": "success", "definition_id": definition.id}

@app.post("/v1/upload")
async def upload_file(file: UploadFile, tenant_id: str = "tenant_001", db: Session = Depends(get_db)):
    os.makedirs("uploads", exist_ok=True)
    file_path = f"uploads/{file.filename}"
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    new_file = FileRegistry(tenant_id=tenant_id, filename=file.filename, source_path=file_path)
    db.add(new_file)
    db.commit()
    db.refresh(new_file)
    
    process_document_task.delay(str(new_file.id))
    return {"status": "processing_started", "file_id": new_file.id}

@app.get("/v1/data/{entity_name}")
def get_entities(entity_name: str, tenant_id: str = "tenant_001", db: Session = Depends(get_db)):
    definition = db.exec(select(EntityDefinition).where(EntityDefinition.name == entity_name, EntityDefinition.tenant_id == tenant_id)).first()
    if not definition: return {"error": "Schema not found"}
    entities = db.exec(select(Entity).where(Entity.definition_id == definition.id)).all()
    return {"entity_type": entity_name, "records": [e.data for e in entities]}
EOF

# 7. Generate workers/celery_app.py
cat << 'EOF' > syntropy-core/workers/celery_app.py
import os
from celery import Celery

REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")
celery_app = Celery("syntropy_workers", broker=REDIS_URL, backend=REDIS_URL, include=['workers.tasks'])

celery_app.conf.update(
    task_serializer='json',
    accept_content=['json'],
    result_serializer='json',
    timezone='UTC'
)
EOF

# 8. Generate workers/tasks.py
cat << 'EOF' > syntropy-core/workers/tasks.py
import os
import instructor
from openai import OpenAI
from celery import shared_task
from sqlmodel import Session, select
from pydantic import create_model, Field
from docling.document_converter import DocumentConverter

from src.db import engine
from src.models.core import FileRegistry, EntityDefinition, Entity

client = instructor.patch(OpenAI(api_key=os.getenv("OPENAI_API_KEY")))
doc_converter = DocumentConverter()

def build_dynamic_schema(name: str, fields_config: dict):
    fields = {}
    for field_name, field_desc in fields_config.items():
        fields[field_name] = (str | None, Field(description=field_desc))
    return create_model(f"{name}_Schema", **fields)

@shared_task(bind=True, max_retries=3)
def process_document_task(self, file_id: str):
    with Session(engine) as db:
        file_record = db.get(FileRegistry, file_id)
        if not file_record: return "File not found"
        
        file_record.status = "PROCESSING"
        db.commit()

        try:
            conv_res = doc_converter.convert(file_record.source_path)
            markdown_text = conv_res.document.export_to_markdown()

            definition = db.exec(select(EntityDefinition).where(EntityDefinition.tenant_id == file_record.tenant_id)).first()
            if not definition:
                file_record.status = "FAILED_NO_SCHEMA"
                db.commit()
                return "Failed: No schema."

            DynamicSchema = build_dynamic_schema(definition.name, definition.schema_config)

            extraction = client.chat.completions.create(
                model="gpt-4o-mini",
                response_model=DynamicSchema,
                messages=[
                    {"role": "system", "content": f"You are a Universal Data Extractor. Extract data for: {definition.name}"},
                    {"role": "user", "content": markdown_text}
                ]
            )

            new_entity = Entity(
                definition_id=definition.id,
                tenant_id=file_record.tenant_id,
                file_id=file_record.id,
                data=extraction.model_dump()
            )
            db.add(new_entity)
            
            file_record.status = "COMPLETED"
            db.commit()
            return f"Successfully extracted data into {definition.name}"

        except Exception as e:
            file_record.status = "FAILED"
            db.commit()
            raise self.retry(exc=e, countdown=10)
EOF

# 9. Create __init__.py files
touch syntropy-core/src/__init__.py
touch syntropy-core/src/models/__init__.py
touch syntropy-core/workers/__init__.py

# 10. Package into a ZIP file
echo "Zipping the repository..."
zip -r syntropy-core.zip syntropy-core/

echo ""
echo "✅ Done! Your repository is ready at ./syntropy-core"
echo "📦 A zipped version has been created at ./syntropy-core.zip"
echo ""
echo "Next Steps:"
echo "1. cd syntropy-core"
echo "2. export OPENAI_API_KEY='sk-yourkey'"
echo "3. docker-compose up -d --build"
