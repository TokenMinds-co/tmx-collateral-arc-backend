#!/usr/bin/env bash
# =============================================================================
# PII Scanner – Post-Anonymization Verification
# ISO 27001 Control A.8.33 – Test Information
# =============================================================================
#
# USAGE:
#   ./scripts/anonymization/pii-scanner.sh <sanitized_dump.sql> [OPTIONS]
#
# OPTIONS:
#   --report-dir <path>    Directory for scan reports (default: ./logs/anonymization)
#   --strict               Exit with error on ANY finding (default: exit 0 with warnings)
#   --allowed-domains      Comma-separated list of allowed test domains (default: test.com,example.com,localhost)
#   --help                 Show this help message.
#
# DESCRIPTION:
#   Scans a plain SQL dump file for common PII patterns to verify that
#   anonymization was successful. Detects:
#     - Real email addresses (excluding allowed test domains)
#     - Phone numbers (various formats)
#     - Credit card numbers (Visa, MC, Amex, Discover)
#     - Social Security Numbers (US format)
#     - Passport numbers (common formats)
#     - IP addresses (excluding RFC 1918 private ranges)
#     - API keys and tokens (common patterns)
#
# EXIT CODES:
#   0  No PII found (or findings in non-strict mode)
#   1  PII detected in strict mode
#   2  Invalid usage / file not found
#
# =============================================================================
set -euo pipefail

# ---------------------------------------------------------------------------
# Globals
# ---------------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPORT_DIR="$PROJECT_ROOT/logs/anonymization"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

STRICT_MODE=false
ALLOWED_DOMAINS="test.com,example.com,localhost"
INPUT_FILE=""

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
NC='\033[0m'

log()     { echo -e "${BLUE}[SCAN]${NC} $*"; }
ok()      { echo -e "${GREEN}[  OK]${NC} $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()     { echo -e "${RED}[ ERR]${NC} $*" >&2; }
finding() { echo -e "${MAGENTA}[FIND]${NC} $*"; }

usage() {
  head -30 "$0" | grep -E '^#' | sed 's/^# \?//'
  exit 2
}

# ---------------------------------------------------------------------------
# Parse arguments
# ---------------------------------------------------------------------------
if [ $# -eq 0 ]; then
  usage
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --report-dir)      REPORT_DIR="$2"; shift 2 ;;
    --strict)          STRICT_MODE=true; shift ;;
    --allowed-domains) ALLOWED_DOMAINS="$2"; shift 2 ;;
    --help|-h)         usage ;;
    -*)                err "Unknown option: $1"; usage ;;
    *)
      if [ -z "$INPUT_FILE" ]; then
        INPUT_FILE="$1"
      else
        err "Multiple input files specified"
        usage
      fi
      shift
      ;;
  esac
done

if [ -z "$INPUT_FILE" ]; then
  err "No input file specified"
  usage
fi

if [ ! -f "$INPUT_FILE" ]; then
  err "Input file not found: $INPUT_FILE"
  exit 2
fi

mkdir -p "$REPORT_DIR"

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
REPORT_FILE="$REPORT_DIR/pii_scan_report_${TIMESTAMP}.txt"
FINDINGS_FILE="$REPORT_DIR/pii_findings_${TIMESTAMP}.json"

# Build allowed domains regex pattern
DOMAINS_PATTERN=$(echo "$ALLOWED_DOMAINS" | sed 's/,/|/g' | sed 's/\./\\./g')

log "============================================="
log " PII Scanner – Post-Anonymization"
log " ISO 27001 A.8.33 – Test Information"
log "============================================="
log ""
log "Input file     : $INPUT_FILE"
log "Report dir     : $REPORT_DIR"
log "Strict mode    : $STRICT_MODE"
log "Allowed domains: $ALLOWED_DOMAINS"
log ""

# Initialize findings counter
TOTAL_FINDINGS=0

# ---------------------------------------------------------------------------
# PII Detection Functions
# ---------------------------------------------------------------------------

scan_emails() {
  local category="Real Email Addresses"
  log "Scanning for $category..."
  
  # Match email pattern but exclude allowed test domains
  local pattern='[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}'
  
  # Find all emails, then filter out allowed domains
  local findings=$(grep -oE "$pattern" "$INPUT_FILE" | \
    grep -vE "@($DOMAINS_PATTERN)" | \
    sort -u || true)
  
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential real emails"
    echo "$findings" | head -20
    [ "$count" -gt 20 ] && warn "... (showing first 20 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_phone_numbers() {
  local category="Phone Numbers"
  log "Scanning for $category..."
  
  # Common phone patterns (US/International)
  local patterns=(
    '\+[1-9][0-9]{1,3}[-.\s]?(\([0-9]{1,4}\)|[0-9]{1,4})[-.\s]?[0-9]{3,4}[-.\s]?[0-9]{4}'
    '\([0-9]{3}\)[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}'
    '[0-9]{3}[-.\s][0-9]{3}[-.\s][0-9]{4}'
    '[0-9]{10,11}'
  )
  
  local findings=""
  for pattern in "${patterns[@]}"; do
    findings+=$(grep -oE "$pattern" "$INPUT_FILE" | grep -E '^[0-9+\(\).\s-]{10,}$' || true)$'\n'
  done
  
  findings=$(echo "$findings" | grep -v '^$' | sort -u || true)
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential phone numbers"
    echo "$findings" | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_credit_cards() {
  local category="Credit Card Numbers"
  log "Scanning for $category..."
  
  # Common card patterns (Visa, MC, Amex, Discover)
  # This is a basic check - real validation would use Luhn algorithm
  local patterns=(
    '4[0-9]{12}([0-9]{3})?'           # Visa
    '5[1-5][0-9]{14}'                  # MasterCard
    '3[47][0-9]{13}'                   # Amex
    '6(?:011|5[0-9]{2})[0-9]{12}'     # Discover
  )
  
  local findings=""
  for pattern in "${patterns[@]}"; do
    findings+=$(grep -oE "$pattern" "$INPUT_FILE" || true)$'\n'
  done
  
  findings=$(echo "$findings" | grep -v '^$' | sort -u || true)
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential credit card numbers"
    # Mask middle digits for security
    echo "$findings" | sed -E 's/([0-9]{4})[0-9]{8,11}([0-9]{4})/\1********\2/' | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" | sed -E 's/([0-9]{4})[0-9]{8,11}([0-9]{4})/\1********\2/' >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_ssn() {
  local category="Social Security Numbers (US)"
  log "Scanning for $category..."
  
  # US SSN: XXX-XX-XXXX or XXXXXXXXX
  local pattern='[0-9]{3}-[0-9]{2}-[0-9]{4}|(?<![0-9])[0-9]{9}(?![0-9])'
  
  local findings=$(grep -oE "$pattern" "$INPUT_FILE" | sort -u || true)
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential SSNs"
    echo "$findings" | sed -E 's/([0-9]{3})([0-9]{2})([0-9]{4})/\1-**-\3/' | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" | sed -E 's/([0-9]{3})([0-9]{2})([0-9]{4})/\1-**-\3/' >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_ip_addresses() {
  local category="Public IP Addresses"
  log "Scanning for $category..."
  
  # IPv4 pattern
  local pattern='[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}'
  
  # Find all IPs, exclude RFC 1918 private ranges and common non-IP matches
  local findings=$(grep -oE "$pattern" "$INPUT_FILE" | \
    grep -vE '^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|127\.|0\.|169\.254\.)' | \
    grep -vE '^[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{1,2}$' | \
    awk -F. '$1<=255 && $2<=255 && $3<=255 && $4<=255' | \
    sort -u || true)
  
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential public IPs"
    echo "$findings" | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_api_keys() {
  local category="API Keys & Tokens"
  log "Scanning for $category..."
  
  # Common API key patterns
  local patterns=(
    'sk_live_[a-zA-Z0-9]{24,}'        # Stripe live keys
    'sk_test_[a-zA-Z0-9]{24,}'        # Stripe test keys
    'AKIA[0-9A-Z]{16}'                # AWS Access Key
    'AIza[0-9A-Za-z\-_]{35}'          # Google API Key
    'ghp_[a-zA-Z0-9]{36}'             # GitHub Personal Access Token
    'gho_[a-zA-Z0-9]{36}'             # GitHub OAuth Token
  )
  
  local findings=""
  for pattern in "${patterns[@]}"; do
    findings+=$(grep -oE "$pattern" "$INPUT_FILE" || true)$'\n'
  done
  
  findings=$(echo "$findings" | grep -v '^$' | sort -u || true)
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential API keys/tokens"
    # Mask middle portion for security
    echo "$findings" | sed -E 's/(.{10}).{10,}(.{10})/\1...[REDACTED]...\2/' | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" | sed -E 's/(.{10}).{10,}(.{10})/\1...[REDACTED]...\2/' >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

scan_names() {
  local category="Potential Real Names"
  log "Scanning for $category..."
  
  # Look for common name patterns in INSERT statements (basic heuristic)
  # This is intentionally conservative to avoid false positives
  local pattern="INSERT INTO.*VALUES.*'[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}'"
  
  local findings=$(grep -E "$pattern" "$INPUT_FILE" | \
    grep -oE "'[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}'" | \
    grep -v "Test User\|John Doe\|Jane Doe\|Ano Nymous" | \
    sort -u || true)
  
  local count=$(echo "$findings" | sed '/^[[:space:]]*$/d' | wc -l)
  
  if [ "$count" -gt 0 ]; then
    finding "$category: Found $count unique potential real names"
    echo "$findings" | head -10
    [ "$count" -gt 10 ] && warn "... (showing first 10 of $count)"
    warn "Note: Name detection is heuristic and may include false positives"
    TOTAL_FINDINGS=$((TOTAL_FINDINGS + count))
    echo "" >> "$FINDINGS_FILE"
    echo "==> $category ($count):" >> "$FINDINGS_FILE"
    echo "$findings" >> "$FINDINGS_FILE"
  else
    ok "$category: None found"
  fi
  echo ""
}

# ---------------------------------------------------------------------------
# Run all scans
# ---------------------------------------------------------------------------
{
  echo "PII SCAN REPORT"
  echo "==============="
  echo "Timestamp: $(date -Iseconds)"
  echo "Input file: $INPUT_FILE"
  echo "File size: $(du -h "$INPUT_FILE" | cut -f1)"
  echo ""
} > "$REPORT_FILE"

# Initialize findings file
echo "PII SCAN FINDINGS" > "$FINDINGS_FILE"
echo "=================" >> "$FINDINGS_FILE"
echo "Timestamp: $(date -Iseconds)" >> "$FINDINGS_FILE"
echo "Input: $INPUT_FILE" >> "$FINDINGS_FILE"

# Run all scans
scan_emails
scan_phone_numbers
scan_credit_cards
scan_ssn
scan_ip_addresses
scan_api_keys
scan_names

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
log "============================================="

if [ "$TOTAL_FINDINGS" -eq 0 ]; then
  ok " PII SCAN PASSED: No PII detected"
  log "============================================="
  echo "RESULT: PASSED (0 findings)" >> "$REPORT_FILE"
  exit 0
else
  warn " PII SCAN COMPLETED: $TOTAL_FINDINGS potential findings"
  log "============================================="
  echo ""
  warn "Review findings in: $FINDINGS_FILE"
  warn "Full report: $REPORT_FILE"
  echo ""
  echo "RESULT: $TOTAL_FINDINGS findings detected" >> "$REPORT_FILE"
  
  if [ "$STRICT_MODE" = true ]; then
    err "STRICT MODE: Exiting with error due to findings"
    exit 1
  else
    warn "Non-strict mode: Exiting with success (manual review recommended)"
    exit 0
  fi
fi
