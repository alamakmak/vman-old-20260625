# VMAN Deployment Guide

VMAN is optimized for a small central VPS and agentless target VPS nodes. The default production shape is:

- FastAPI backend on `127.0.0.1:8765`.
- Static frontend assets served by the API or reverse proxy.
- SQLite database on local disk.
- Local SQLite-backed worker queue.
- No Redis, Docker, local LLM, or persistent Node.js process required.

## Production configuration checklist

Create `/etc/vman/vman.env` or another root-owned environment file with mode `0600`.

Required values:

```env
VMAN_ENV=production
VMAN_DATABASE_URL=sqlite:////var/lib/vman/vman.db
VMAN_MASTER_KEY=<generate with scripts/generate-master-key.py>
VMAN_SESSION_SECRET=<generate with python secrets.token_urlsafe(64)>
VMAN_ALLOWED_ORIGINS=https://vman.example.com
VMAN_API_HOST=127.0.0.1
VMAN_API_PORT=8765
VMAN_FRONTEND_MODE=static
VMAN_QUEUE_BACKEND=sqlite
VMAN_ENABLE_REDIS=false
UVICORN_WORKERS=1
VMAN_WORKER_CONCURRENCY=1
VMAN_MAX_PARALLEL_HOST_JOBS=1
VMAN_MAX_GLOBAL_JOBS=1
VMAN_LOG_RETENTION_DAYS=7
VMAN_METRICS_RETENTION_DAYS=7
```

Optional reverse proxy setting:

```env
# Use only when Cloudflare Tunnel/Caddy/Nginx is trusted to set X-Forwarded-For.
VMAN_TRUSTED_PROXY_HOPS=1
```

Leave `VMAN_TRUSTED_PROXY_HOPS=0` when VMAN is directly exposed or when the proxy does not sanitize client-supplied forwarding headers.

## Install with systemd

```bash
git clone https://github.com/alamakmak/vman.git /home/ubuntu/vman
cd /home/ubuntu/vman
uv venv --python 3.12 .venv
uv pip install -e '.[dev]'
python scripts/generate-master-key.py
sudo install -d -m 0750 /etc/vman /var/lib/vman
sudo cp .env.example /etc/vman/vman.env
sudo chmod 0600 /etc/vman/vman.env
sudo editor /etc/vman/vman.env
sudo bash scripts/install-systemd.sh
curl http://127.0.0.1:8765/api/health
```

## Cloudflare Tunnel recommendation

For VPS providers that expose only a non-standard inbound SSH port, run the dashboard behind an outbound Cloudflare Tunnel instead of opening 80/443. Point the public hostname at `http://127.0.0.1:8765` and set `VMAN_ALLOWED_ORIGINS` to that HTTPS hostname.

## Deployment smoke test

After systemd start or restart:

```bash
systemctl status vman-api --no-pager
systemctl status vman-worker --no-pager
curl -fsS http://127.0.0.1:8765/api/health
python -m pytest tests/integration/test_auth_api.py tests/integration/test_csrf.py -q
```

Do not add real target credentials until health, auth, CSRF/CORS, policy, audit, and backup checks pass.

## Backup and restore reminder

The SQLite database contains encrypted credential payloads, audit events, jobs, and host inventory. A DB backup is useful only with the correct `VMAN_MASTER_KEY`. Store the master key separately from routine DB backups unless you intentionally need a full disaster-recovery bundle.
