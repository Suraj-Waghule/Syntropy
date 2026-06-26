# Syntropy Universal Engine

A document intelligence engine that extracts structured data from any file using OpenAI GPT-4. Define a schema once, upload documents, and get back clean JSON — automatically.

---

## How it works

```
Client
  │
  ├─ POST /v1/schema/create   ─► PostgreSQL (entity_definitions)
  │
  ├─ POST /v1/upload          ─► uploads/  +  PostgreSQL (files)
  │                                │
  │                                └─► Redis (Celery queue)
  │                                          │
  │                                          ▼
  │                                    Celery Worker
  │                                    ├─ Docling (PDF/DOCX → text)
  │                                    └─ OpenAI GPT-4o-mini
  │                                          │
  │                                          ▼
  │                                    PostgreSQL (entities)
  │
  └─ GET  /v1/data/{name}     ◄── PostgreSQL (entities)
```

1. **Define a schema** — tell the engine what fields to extract (e.g. `company_name`, `amount`, `due_date`)
2. **Upload a document** — `.pdf`, `.docx`, `.txt`, or `.md`
3. **Wait ~15 s** — the Celery worker converts the file, sends it to OpenAI, and saves the result
4. **Fetch results** — a clean JSON array matching your schema

---

## Tech stack

| Layer | Technology |
|---|---|
| API | FastAPI + Uvicorn |
| Task queue | Celery 5 + Redis |
| Database | PostgreSQL 15 + SQLModel (SQLAlchemy) |
| AI extraction | OpenAI GPT-4o-mini via `instructor` |
| Document parsing | Docling (PDF, DOCX, etc.) |
| Container runtime | Docker / docker-compose |

---

## Project structure

```
syntropy-core/
├── src/
│   ├── main.py            # FastAPI app, routes, lifespan, middleware
│   ├── auth.py            # X-API-Key authentication dependency
│   ├── db.py              # SQLAlchemy engine + session factory
│   ├── logging_config.py  # Centralised logging setup
│   ├── schemas.py         # Pydantic response models
│   └── models/
│       └── core.py        # ORM models: FileRegistry, EntityDefinition, Entity
├── workers/
│   ├── celery_app.py      # Celery app + broker config
│   └── tasks.py           # process_document_task
├── uploads/               # Uploaded files (runtime, not committed)
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── .env.example           # Template — copy to .env and fill in secrets
└── .gitignore
```

---

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose (or Podman + podman-compose)
- An [OpenAI API key](https://platform.openai.com/api-keys)

---

## Quick start

### 1. Clone and configure

```bash
git clone <repo-url>
cd syntropy-core

cp .env.example .env
```

Edit `.env` and fill in the three required values:

```env
OPENAI_API_KEY=sk-...          # Your OpenAI key
POSTGRES_PASSWORD=<strong-pw>  # Choose any password
API_SECRET_KEY=<strong-secret> # Any long random string
```

> Generate a strong secret: `python3 -c "import secrets; print(secrets.token_hex(32))"`

### 2. Start all services

```bash
docker compose up -d --build
```

This starts four containers: `postgres`, `redis`, `api`, `worker`.

### 3. Verify everything is up

```bash
docker compose ps          # all containers should be "running"
curl http://localhost:8080/healthz   # → {"status":"ok"}
```

### 4. Explore the API

Open the interactive docs: **http://localhost:8080/docs**

All requests require the header:
```
X-API-Key: <your API_SECRET_KEY>
```

---

## API reference

All endpoints require the `X-API-Key` header.

### `POST /v1/schema/create`

Register a new extraction schema for a tenant.

**Query parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `name` | string | ✅ | Schema name — must be a valid identifier (e.g. `invoice`) |
| `tenant_id` | string | ✅ | Your tenant identifier |

**Request body** — a JSON object mapping field names to descriptions:

```json
{
  "company_name": "The name of the company that issued the invoice",
  "amount": "The total monetary amount due",
  "due_date": "The payment due date",
  "invoice_date": "The date the invoice was issued"
}
```

**Response**

```json
{
  "status": "success",
  "definition_id": "c242ab1a-9135-4149-a0c5-6bd9aaf7bf9b"
}
```

---

### `POST /v1/upload`

Upload a document for asynchronous extraction.

**Query parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `tenant_id` | string | ✅ | Must match the tenant used when creating the schema |

**Form data**

| Field | Description |
|---|---|
| `file` | The document to process (PDF, DOCX, TXT, MD — max 50 MB) |

**Supported file types**

| Extension | MIME type | Parser |
|---|---|---|
| `.pdf` | `application/pdf` | Docling |
| `.docx` | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | Docling |
| `.txt` | `text/plain` | Direct read |
| `.md` | `text/markdown` | Direct read |

**Response**

```json
{
  "status": "processing_started",
  "file_id": "f7e3b2a1-..."
}
```

Processing is asynchronous. Poll `GET /v1/data/{entity_name}` until records appear (typically 10–30 s).

---

### `GET /v1/data/{entity_name}`

Retrieve all records extracted for a schema.

**Path parameters**

| Parameter | Description |
|---|---|
| `entity_name` | The `name` used in `POST /v1/schema/create` |

**Query parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `tenant_id` | string | ✅ | Tenant identifier |

**Response**

```json
{
  "entity_type": "invoice",
  "records": [
    {
      "company_name": "ACME Corporation",
      "amount": "0.50",
      "due_date": "Feb 15th, 2026",
      "invoice_date": "Feb 14th, 2026"
    }
  ]
}
```

---

### `GET /healthz`

Liveness probe — no authentication required.

```json
{ "status": "ok" }
```

---

## Full example (cURL)

```bash
API=http://localhost:8080
KEY=<your-API_SECRET_KEY>

# 1. Create schema
curl -s -X POST "$API/v1/schema/create?name=invoice&tenant_id=acme" \
  -H "X-API-Key: $KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "company_name": "Company that issued the invoice",
    "amount": "Total amount due",
    "due_date": "Payment due date",
    "invoice_date": "Invoice issue date"
  }' | jq

# 2. Upload a document
curl -s -X POST "$API/v1/upload?tenant_id=acme" \
  -H "X-API-Key: $KEY" \
  -F "file=@/path/to/invoice.pdf" | jq

# 3. Poll for results (after ~20 s)
curl -s "$API/v1/data/invoice?tenant_id=acme" \
  -H "X-API-Key: $KEY" | jq
```

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | ✅ | OpenAI API key for GPT-4o-mini |
| `POSTGRES_PASSWORD` | ✅ | PostgreSQL password |
| `API_SECRET_KEY` | ✅ | Secret used to authenticate API requests |
| `DATABASE_URL` | auto-set | Defaults to the docker-compose postgres service |
| `REDIS_URL` | auto-set | Defaults to the docker-compose redis service |

---

## Development

### Run outside Docker

```bash
# Start only the backing services
docker compose up -d postgres redis

# Install dependencies
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Export env vars
export $(cat .env | xargs)
export DATABASE_URL="postgresql://syntropy_user:${POSTGRES_PASSWORD}@localhost:5432/syntropy_db"
export REDIS_URL="redis://localhost:6379/0"

# Start API
uvicorn src.main:app --reload --port 8080

# Start worker (separate terminal, same env vars)
celery -A workers.celery_app worker --loglevel=info -c 4
```

### Rebuild after code changes

```bash
docker compose up -d --build api worker
```

### View logs

```bash
docker compose logs -f api       # API logs
docker compose logs -f worker    # Worker / Celery logs
docker compose logs -f           # All services
```

### Connect to the database

```bash
docker compose exec postgres psql -U syntropy_user -d syntropy_db

-- Useful queries
SELECT id, filename, status, created_at FROM files ORDER BY created_at DESC LIMIT 10;
SELECT id, tenant_id, name FROM entity_definitions;
SELECT id, tenant_id, data FROM entities;
```

---

## Troubleshooting

### No records returned after upload

1. Check the worker processed the task:
   ```bash
   docker compose logs worker --tail 50
   ```
   Look for `Successfully processed file_id=...` or any error.

2. Verify the tenant_id matches between schema creation and upload.

3. The worker retries up to 3 times with exponential backoff (10 s → 20 s → 40 s) for transient errors.

### `OPENAI_API_KEY` error on worker start

The worker validates the key at startup and refuses to start if it's missing. Check your `.env` file:
```bash
grep OPENAI_API_KEY .env
```

### `403 Forbidden` on API calls

Every request requires the `X-API-Key` header matching `API_SECRET_KEY` in your `.env`.

### Postgres / Redis connection errors

Ensure the containers are healthy before the API/worker start:
```bash
docker compose ps
```
Both `postgres` and `redis` should show `healthy` / `running`. The `api` and `worker` services will wait for `postgres` to pass its health check before starting.

### Rebuilding from scratch

```bash
docker compose down -v   # removes containers AND the postgres volume
docker compose up -d --build
```

---

## Security notes

- `.env` is in `.gitignore` — never commit it
- Uploaded files are stored with random UUID filenames to prevent path traversal
- PostgreSQL and Redis ports are bound to `127.0.0.1` only — not reachable from outside the host
- The Docker container runs as a non-root user (`appuser`)
- File uploads are limited to 50 MB and restricted to four content types
