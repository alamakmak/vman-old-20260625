#!/usr/bin/env bash
set -euo pipefail

# VMAN Deployment Script
# Creates systemd units for vman-api and vman-worker, starts them, and verifies health.

# Configuration
REPO_ROOT="/home/ubuntu/vman"
VMCONF_DIR="/etc/vman"
ENV_FILE="${VMCONF_DIR}/vman.env"
API_SERVICE="/etc/systemd/system/vman-api.service"
WORKER_SERVICE="/etc/systemd/system/vman-worker.service"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() { echo -e "${GREEN}[INFO]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*" >&2; }

# Ensure we are in the repo root
cd "${REPO_ROOT}" || { log_error "Cannot change to repository root ${REPO_ROOT}"; exit 1; }

# Create /etc/vman directory
if [[ ! -d "${VMCONF_DIR}" ]]; then
    log_info "Creating ${VMCONF_DIR}"
    mkdir -p "${VMCONF_DIR}"
fi

# Environment file template
if [[ ! -f "${ENV_FILE}" ]]; then
    log_info "Creating environment file template at ${ENV_FILE}"
    cp .env.example "${ENV_FILE}"
    # Leave safe placeholders; operators must replace before production use.
    sed -i 's|^VMAN_MASTER_KEY=.*|VMAN_MASTER_KEY=change-me-generate-with-generate-master-key|' "${ENV_FILE}"
    sed -i 's|^VMAN_SESSION_SECRET=.*|VMAN_SESSION_SECRET=change-me-generate-with-secrets-token-urlsafe|' "${ENV_FILE}"
    chmod 0600 "${ENV_FILE}"
else
    log_info "Environment file already exists at ${ENV_FILE}; skipping"
fi

# Determine service user (prefer www-data, fallback to nogroup)
if id -u www-data >/dev/null 2>&1; then
    SERVICE_USER="www-data"
    SERVICE_GROUP="www-data"
else
    SERVICE_USER="nogroup"
    SERVICE_GROUP="nogroup"
fi

# Function to create service file if missing or outdated
create_service() {
    local service_path="$1"
    local service_name="$2"
    local description="$3"
    local exec_start="$4"
    local user="${5:-www-data}"
    local group="${6:-www-data}"

    if [[ -f "${service_path}" ]]; then
        # Check if the ExecStart line matches what we want
        if grep -q "^ExecStart=${exec_start}" "${service_path}" 2>/dev/null; then
            log_info "Service ${service_name} already exists with correct ExecStart; skipping"
            return
        else
            log_warn "Service ${service_name} exists but differs; overwriting"
        fi
    fi

    log_info "Creating systemd service: ${service_path}"
    cat > "${service_path}" <<EOSERVICE
[Unit]
Description=${description}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=${VMCONF_DIR}/vman.env
ExecStart=${exec_start}
WorkingDirectory=${REPO_ROOT}
User=${user}
Group=${group}
Restart=on-failure
RestartSec=5s
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=read-only
ProtectSystem=full
ReadWritePaths=${REPO_ROOT}/data ${VMCONF_DIR}

[Install]
WantedBy=multi-user.target
EOSERVICE
}

# vman-api service: runs uvicorn (worker started separately via its own service)
# We'll use uv if available, else fallback to python -m uvicorn
if command -v uv >/dev/null 2>&1; then
    UV_CMD="uv"
else
    UV_CMD="python -m"
fi

API_EXEC="${UV_CMD} uvicorn vman.main:app --host \${VMAN_API_HOST:-127.0.0.1} --port \${VMAN_API_PORT:-8765} --workers \${VMAN_UVICORN_WORKERS:-1}"
create_service "${API_SERVICE}" "vman-api" "VMAN API Service" "${API_EXEC}" "${SERVICE_USER}" "${SERVICE_GROUP}"

# vman-worker service: runs a dedicated worker runner
WORKER_SCRIPT="/usr/local/bin/vman-worker"
if [[ ! -f "${WORKER_SCRIPT}" ]]; then
    log_info "Creating worker runner script at ${WORKER_SCRIPT}"
    cat > "${WORKER_SCRIPT}" <<'WORKEREOF'
#!/usr/bin/env python3
"""Runner for VMAN worker as a standalone service."""
import os
import sys
import time
import signal
from vman.main import start_background_worker, _stop_background_worker

def main():
    # Start the worker (this will create and start the global worker)
    worker = start_background_worker()
    if worker is None:
        print("Failed to start worker", file=sys.stderr)
        sys.exit(1)

    def signal_handler(sig, frame):
        print(f"Received signal {sig}, stopping worker...")
        _stop_background_worker()
        sys.exit(0)

    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

    # Keep the main thread alive while the worker runs in background
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        _stop_background_worker()

if __name__ == "__main__":
    main()
WORKEREOF
    chmod +x "${WORKER_SCRIPT}"
else
    log_info "Worker runner script already exists at ${WORKER_SCRIPT}"
fi

WORKER_EXEC="${WORKER_SCRIPT}"
create_service "${WORKER_SERVICE}" "vman-worker" "VMAN Worker Service" "${WORKER_EXEC}" "${SERVICE_USER}" "${SERVICE_GROUP}"

# Reload systemd daemon
log_info "Reloading systemd daemon"
systemctl daemon-reload

# Enable and start services
log_info "Enabling and starting vman-api and vman-worker"
systemctl enable vman-api.service
systemctl enable vman-worker.service
systemctl restart vman-api.service
systemctl restart vman-worker.service

# Wait for API to be ready
log_info "Waiting for API to become available..."
MAX_WAIT=30
ELAPSED=0
while [[ $ELAPSED -lt $MAX_WAIT ]]; do
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8765/api/health 2>/dev/null || echo "000")
    if [[ "${STATUS}" == "200" ]]; then
        log_info "API is healthy!"
        break
    fi
    sleep 1
    ((ELAPSED++))
    if [[ $ELAPSED -eq $MAX_WAIT ]]; then
        log_error "API did not become healthy within ${MAX_WAIT} seconds"
        journalctl -u vman-api.service --no-pager -n 20 || true
        exit 1
    fi
done

log_info "Installation complete. You can check service status with:"
log_info "  systemctl status vman-api"
log_info "  systemctl status vman-worker"
log_info "Edit ${ENV_FILE} to configure your deployment, then restart services."