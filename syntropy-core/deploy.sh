#!/usr/bin/env bash
# deploy.sh — start Syntropy locally with Podman
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
info()  { echo -e "${CYAN}▶ $*${NC}"; }
ok()    { echo -e "${GREEN}✔ $*${NC}"; }
warn()  { echo -e "${YELLOW}⚠ $*${NC}"; }
die()   { echo -e "${RED}✘ $*${NC}"; exit 1; }

# ── 1. Check prerequisites ──────────────────────────────────────────────────
info "Checking prerequisites..."

command -v podman         >/dev/null || die "podman not found — install from https://podman.io"
command -v podman-compose >/dev/null || die "podman-compose not found — run: pip install podman-compose"

# Ensure the Podman machine is running (macOS only)
if [[ "$(uname)" == "Darwin" ]]; then
  if ! podman machine list --format '{{.Running}}' 2>/dev/null | grep -q true; then
    warn "Podman machine is not running. Starting it..."
    podman machine start
  fi
fi
ok "Podman $(podman --version | awk '{print $3}') ready"

# ── 2. Validate .env ────────────────────────────────────────────────────────
info "Validating .env..."

[[ -f .env ]] || die ".env file not found — copy .env.example to .env and fill in your secrets"

check_var() {
  local val
  val=$(grep "^${1}=" .env | cut -d= -f2-)
  if [[ -z "$val" || "$val" == *"your-"* || "$val" == *"here"* ]]; then
    die "${1} is not set in .env — please edit .env and add a real value"
  fi
}

check_var GEMINI_API_KEY
check_var POSTGRES_PASSWORD
check_var API_SECRET_KEY
ok ".env looks good"

# ── 3. Build UI if needed ───────────────────────────────────────────────────
if [[ ! -f static/index.html ]] || [[ -n "$(find ui/src -newer static/index.html 2>/dev/null)" ]]; then
  info "Building React UI..."
  command -v node >/dev/null || die "node not found — install Node.js 18+ to build the UI"
  (cd ui && npm ci --silent && npm run build)
  ok "UI built → static/"
else
  ok "UI already built (static/index.html is up to date)"
fi

# ── 4. Ensure runtime directories exist ────────────────────────────────────
mkdir -p uploads
ok "uploads/ ready"

# ── 5. Pull base images ─────────────────────────────────────────────────────
info "Pulling base images (first run may take a minute)..."
podman pull postgres:15   --quiet &
podman pull redis:7-alpine --quiet &
wait
ok "Base images ready"

# ── 6. Build app images ─────────────────────────────────────────────────────
info "Building application images..."
podman-compose build --no-cache 2>&1 | grep -E "^(Step|---|\s*--->|Successfully|Error)" || true
ok "Images built"

# ── 7. Start services ───────────────────────────────────────────────────────
info "Starting services..."
podman-compose up -d

# ── 8. Wait for health checks ───────────────────────────────────────────────
info "Waiting for postgres to be healthy..."
for i in $(seq 1 30); do
  if podman-compose exec -T postgres pg_isready -U syntropy_user -d syntropy_db >/dev/null 2>&1; then
    ok "PostgreSQL is ready"
    break
  fi
  [[ $i -eq 30 ]] && die "PostgreSQL did not become healthy in time"
  sleep 2
done

info "Waiting for API to respond..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:8080/healthz >/dev/null 2>&1; then
    ok "API is up"
    break
  fi
  [[ $i -eq 30 ]] && die "API did not start in time — check logs: podman-compose logs api"
  sleep 2
done

# ── 9. Summary ──────────────────────────────────────────────────────────────
API_KEY=$(grep "^API_SECRET_KEY=" .env | cut -d= -f2-)

echo ""
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}  🚀 Syntropy is running!${NC}"
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "  UI & API  → ${CYAN}http://localhost:8080${NC}"
echo -e "  API Docs  → ${CYAN}http://localhost:8080/docs${NC}"
echo ""
echo -e "  API Key   : ${YELLOW}${API_KEY}${NC}"
echo -e "  Tenant    : set in the UI settings panel"
echo ""
echo -e "  Logs      : ${CYAN}podman-compose logs -f${NC}"
echo -e "  Status    : ${CYAN}podman-compose ps${NC}"
echo -e "  Stop      : ${CYAN}podman-compose down${NC}"
echo ""
