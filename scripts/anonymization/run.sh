#!/usr/bin/env bash
# =============================================================================
# PostgreSQL Data Anonymization Pipeline
# ISO 27001 Control A.8.33 – Test Information
# =============================================================================
#
# USAGE:
#   ./scripts/anonymization/run.sh [OPTIONS]
#
# OPTIONS:
#   --source-dump <path>   Path to an existing pg_dump file to use instead of
#                          creating a live dump from the source database.
#   --output-dir  <path>   Directory for the sanitized dump (default: ./logs/anonymization)
#   --keep-etl             Do not tear down the ETL container after completion.
#   --scan-pii             Run PII scanner on the sanitized dump after completion.
#   --strict-scan          Run PII scanner in strict mode (exit with error on findings).
#   --help                 Show this help message.
#
# ENVIRONMENT (override via .env.anonymization or shell exports):
#   SOURCE_DB_HOST       Source (prod) database host
#   SOURCE_DB_PORT       Source (prod) database port  (default: 5432)
#   SOURCE_DB_NAME       Source (prod) database name
#   SOURCE_DB_USER       Source (prod) database user
#   SOURCE_DB_PASSWORD   Source (prod) database password (prefer PGPASSFILE)
#
# FLOW:
#   1. Spin up a temporary PostgreSQL container ("ETL instance")
#   2. Restore the production dump into a database named "anon_<dbname>"
#   3. Execute anonymize.sql against the restored copy
#   4. Export the sanitized database as a compressed dump
#   5. Tear down the ETL container
#
# =============================================================================
set -euo pipefail

# ---------------------------------------------------------------------------
# Globals
# ---------------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.etl.yml"
SQL_FILE="$SCRIPT_DIR/anonymize.sql"
LOG_DIR="$PROJECT_ROOT/logs/anonymization"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

# ETL container settings
ETL_CONTAINER_NAME="anon_etl_postgres"
ETL_DB_PORT="${ETL_DB_PORT:-15432}"
ETL_PROJECT_NAME="anon_etl"

# Defaults
SOURCE_DUMP=""
OUTPUT_DIR="$LOG_DIR"
KEEP_ETL=false
RUN_PII_SCAN=false
STRICT_PII_SCAN=false

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Colour

log()   { echo -e "${BLUE}[ANON]${NC} $*"; }
ok()    { echo -e "${GREEN}[  OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()   { echo -e "${RED}[ ERR]${NC} $*" >&2; }

cleanup() {
  if [ "$KEEP_ETL" = false ]; then
    log "Tearing down ETL container …"
    docker compose -p "$ETL_PROJECT_NAME" -f "$COMPOSE_FILE" down -v --remove-orphans 2>/dev/null || true
  else
    warn "ETL container kept alive (--keep-etl). Remember to tear it down manually:"
    warn "  docker compose -p $ETL_PROJECT_NAME -f $COMPOSE_FILE down -v"
  fi
}
trap cleanup EXIT

usage() {
  head -35 "$0" | grep -E '^#' | sed 's/^# \?//'
  exit 0
}

wait_for_pg() {
  local host="$1" port="$2" user="$3" retries="${4:-30}"
  log "Waiting for PostgreSQL at $host:$port …"
  for i in $(seq 1 "$retries"); do
    if PGPASSWORD="$ETL_DB_PASSWORD" psql -h "$host" -p "$port" -U "$user" -d postgres -c "SELECT 1" >/dev/null 2>&1; then
      ok "PostgreSQL is ready (attempt $i/$retries)"
      return 0
    fi
    sleep 2
  done
  err "PostgreSQL did not become ready after $retries attempts"
  return 1
}

# ---------------------------------------------------------------------------
# Parse arguments
# ---------------------------------------------------------------------------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --source-dump)  SOURCE_DUMP="$2"; shift 2 ;;
    --output-dir)   OUTPUT_DIR="$2";  shift 2 ;;
    --keep-etl)     KEEP_ETL=true;    shift   ;;
    --scan-pii)     RUN_PII_SCAN=true; shift  ;;
    --strict-scan)  RUN_PII_SCAN=true; STRICT_PII_SCAN=true; shift ;;
    --help|-h)      usage ;;
    *) err "Unknown option: $1"; usage ;;
  esac
done

# ---------------------------------------------------------------------------
# Load environment
# ---------------------------------------------------------------------------
ENV_FILE="$SCRIPT_DIR/.env.anonymization"
if [ -f "$ENV_FILE" ]; then
  log "Loading environment from $ENV_FILE"
  set -a; source "$ENV_FILE"; set +a
fi

SOURCE_DB_HOST="${SOURCE_DB_HOST:-localhost}"
SOURCE_DB_PORT="${SOURCE_DB_PORT:-5432}"
SOURCE_DB_NAME="${SOURCE_DB_NAME:-general}"
SOURCE_DB_USER="${SOURCE_DB_USER:-danzr}"
SOURCE_DB_PASSWORD="${SOURCE_DB_PASSWORD:-}"

# ETL credentials (use POSTGRES_USER/PASSWORD from env file, or generate)
ETL_DB_USER="${POSTGRES_USER:-etl_admin}"
ETL_DB_PASSWORD="${POSTGRES_PASSWORD:-etl_$(openssl rand -hex 12)}"

ANON_DB_NAME="anon_${SOURCE_DB_NAME}"

# ---------------------------------------------------------------------------
# Pre-flight checks
# ---------------------------------------------------------------------------
log "============================================="
log " Data Anonymization Pipeline"
log " ISO 27001 A.8.33 – Test Information"
log "============================================="
log ""
log "Timestamp : $TIMESTAMP"
log "Source DB  : $SOURCE_DB_USER@$SOURCE_DB_HOST:$SOURCE_DB_PORT/$SOURCE_DB_NAME"
log "ETL DB User: $ETL_DB_USER"
log "Anon DB   : $ANON_DB_NAME"
log "Output    : $OUTPUT_DIR"
log ""

for cmd in docker psql pg_dump pg_restore; do
  if ! command -v "$cmd" &>/dev/null; then
    err "Required command '$cmd' not found. Please install it."
    exit 1
  fi
done

mkdir -p "$OUTPUT_DIR"

# ---------------------------------------------------------------------------
# Step 1: Create production dump (unless --source-dump was provided)
# ---------------------------------------------------------------------------
if [ -n "$SOURCE_DUMP" ]; then
  if [ ! -f "$SOURCE_DUMP" ]; then
    err "Source dump not found: $SOURCE_DUMP"
    exit 1
  fi
  log "Using provided source dump: $SOURCE_DUMP"
  DUMP_FILE="$SOURCE_DUMP"
else
  DUMP_FILE="$OUTPUT_DIR/source_dump_${TIMESTAMP}.dump"
  log "Step 1/5 — Creating production dump → $DUMP_FILE"
  PGPASSWORD="$SOURCE_DB_PASSWORD" pg_dump \
    -h "$SOURCE_DB_HOST" \
    -p "$SOURCE_DB_PORT" \
    -U "$SOURCE_DB_USER" \
    -d "$SOURCE_DB_NAME" \
    -Fc \
    --no-owner \
    --no-privileges \
    -f "$DUMP_FILE"
  ok "Dump created ($(du -h "$DUMP_FILE" | cut -f1))"
fi

# ---------------------------------------------------------------------------
# Step 2: Spin up ETL PostgreSQL container
# ---------------------------------------------------------------------------
log "Step 2/5 — Starting ETL PostgreSQL container …"

# Create docker-compose for ETL if it doesn't exist yet
if [ ! -f "$COMPOSE_FILE" ]; then
  cat > "$COMPOSE_FILE" <<'COMPOSEYML'
services:
  etl-postgres:
    image: postgres:17-alpine
    container_name: anon_etl_postgres
    restart: "no"
    env_file:
      - .env.anonymization
    ports:
      - "${ETL_DB_PORT:-15432}:5432"
    deploy:
      resources:
        limits:
          memory: 512M
          cpus: '1.0'
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER:-postgres}"]
      interval: 5s
      timeout: 5s
      retries: 10
      start_period: 10s
    tmpfs:
      - /var/lib/postgresql/data
COMPOSEYML
fi

ETL_DB_PORT="$ETL_DB_PORT" docker compose -p "$ETL_PROJECT_NAME" -f "$COMPOSE_FILE" up -d
wait_for_pg "localhost" "$ETL_DB_PORT" "$ETL_DB_USER"

# ---------------------------------------------------------------------------
# Step 3: Restore dump into the ETL database as "anon_<dbname>"
# ---------------------------------------------------------------------------
log "Step 3/5 — Restoring dump into ETL database '$ANON_DB_NAME' …"

PGPASSWORD="$ETL_DB_PASSWORD" psql \
  -h localhost -p "$ETL_DB_PORT" -U "$ETL_DB_USER" -d postgres \
  -c "DROP DATABASE IF EXISTS \"$ANON_DB_NAME\";" \
  -c "CREATE DATABASE \"$ANON_DB_NAME\";"

PGPASSWORD="$ETL_DB_PASSWORD" pg_restore \
  -h localhost -p "$ETL_DB_PORT" -U "$ETL_DB_USER" \
  -d "$ANON_DB_NAME" \
  --no-owner \
  --no-privileges \
  --if-exists \
  --clean \
  "$DUMP_FILE" 2>&1 | grep -v "^pg_restore: warning:" || true

ok "Dump restored into $ANON_DB_NAME"

# ---------------------------------------------------------------------------
# Step 4: Run anonymization SQL
# ---------------------------------------------------------------------------
log "Step 4/5 — Running anonymization script …"

PGPASSWORD="$ETL_DB_PASSWORD" psql \
  -h localhost -p "$ETL_DB_PORT" -U "$ETL_DB_USER" \
  -d "$ANON_DB_NAME" \
  -v ON_ERROR_STOP=1 \
  -f "$SQL_FILE" \
  2>&1 | tee "$OUTPUT_DIR/anonymization_run_${TIMESTAMP}.log"

ok "Anonymization complete"

# ---------------------------------------------------------------------------
# Step 5: Export the sanitized database
# ---------------------------------------------------------------------------
SANITIZED_DUMP="$OUTPUT_DIR/sanitized_${SOURCE_DB_NAME}_${TIMESTAMP}.dump"
SANITIZED_SQL="$OUTPUT_DIR/sanitized_${SOURCE_DB_NAME}_${TIMESTAMP}.sql"

log "Step 5/5 — Exporting sanitized database …"

# Custom-format dump (for pg_restore)
PGPASSWORD="$ETL_DB_PASSWORD" pg_dump \
  -h localhost -p "$ETL_DB_PORT" -U "$ETL_DB_USER" \
  -d "$ANON_DB_NAME" \
  -Fc \
  --no-owner \
  --no-privileges \
  -f "$SANITIZED_DUMP"

# Plain SQL dump (for manual inspection / import)
PGPASSWORD="$ETL_DB_PASSWORD" pg_dump \
  -h localhost -p "$ETL_DB_PORT" -U "$ETL_DB_USER" \
  -d "$ANON_DB_NAME" \
  --no-owner \
  --no-privileges \
  -f "$SANITIZED_SQL"

ok "Sanitized dumps created:"
ok "  Binary : $SANITIZED_DUMP ($(du -h "$SANITIZED_DUMP" | cut -f1))"
ok "  SQL    : $SANITIZED_SQL ($(du -h "$SANITIZED_SQL" | cut -f1))"

# ---------------------------------------------------------------------------
# Cleanup source dump (we keep the sanitized one only)
# ---------------------------------------------------------------------------
if [ -z "$SOURCE_DUMP" ] && [ -f "$DUMP_FILE" ]; then
  log "Removing raw source dump (contains PII) …"
  rm -f "$DUMP_FILE"
  ok "Source dump removed"
fi

# ---------------------------------------------------------------------------
# Optional: Run PII Scanner
# ---------------------------------------------------------------------------
if [ "$RUN_PII_SCAN" = true ]; then
  log ""
  log "============================================="
  log " Running PII Scanner on sanitized dump"
  log "============================================="
  log ""
  
  PII_SCANNER="$SCRIPT_DIR/pii-scanner.sh"
  
  if [ ! -f "$PII_SCANNER" ]; then
    warn "PII scanner not found: $PII_SCANNER"
    warn "Skipping PII scan. Download from the scripts/anonymization directory."
  else
    SCAN_ARGS=("$SANITIZED_SQL" "--report-dir" "$OUTPUT_DIR")
    
    if [ "$STRICT_PII_SCAN" = true ]; then
      SCAN_ARGS+=("--strict")
    fi
    
    if "$PII_SCANNER" "${SCAN_ARGS[@]}"; then
      ok "PII scan completed successfully"
    else
      if [ "$STRICT_PII_SCAN" = true ]; then
        err "PII scan failed in strict mode"
        exit 1
      else
        warn "PII scan completed with findings (non-strict mode)"
      fi
    fi
  fi
  log ""
fi

# ---------------------------------------------------------------------------
# Done
# ---------------------------------------------------------------------------
echo ""
log "============================================="
ok " Anonymization pipeline completed successfully"
log "============================================="
log ""
log "Sanitized dump is ready at:"
log "  $SANITIZED_DUMP"
log ""
log "To restore into a dev/staging database:"
log "  pg_restore -h <host> -p <port> -U <user> -d <dbname> --no-owner --clean --if-exists $SANITIZED_DUMP"
log ""
log "Or import the plain SQL:"
log "  psql -h <host> -p <port> -U <user> -d <dbname> -f $SANITIZED_SQL"
log ""
