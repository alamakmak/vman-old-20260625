"""Host inventory HTTP routes (Milestone 2 / Task 8)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from vman.api.deps import CurrentUser
from vman.db import models
from vman.db.session import get_sessionmaker
from vman.schemas.hosts import HostCreate, HostOut, HostUpdate
from vman.security.audit import AuditService
from vman.security.csrf import require_csrf
from vman.security.redaction import default_redactor
from vman.services.hosts import HostService, HostServiceError

router = APIRouter(prefix="/api/hosts", tags=["hosts"])


def _service() -> HostService:
    return HostService(
        session_factory=get_sessionmaker(),
        audit=AuditService(
            session_factory=get_sessionmaker(),
            redactor=default_redactor(),
        ),
    )


def _to_out(host: models.Host) -> HostOut:
    return HostOut(
        id=host.id,
        name=host.name,
        hostname_or_ip=host.hostname_or_ip,
        ssh_port=host.ssh_port,
        username=host.username,
        auth_method=host.auth_method,
        credential_id=host.credential_id,
        sudo_mode=host.sudo_mode,
        host_key_fingerprint=host.host_key_fingerprint,
        host_key_algorithm=host.host_key_algorithm,
        os_family=host.os_family,
        os_name=host.os_name,
        os_version=host.os_version,
        package_manager=host.package_manager,
        arch=host.arch,
        cpu_cores=host.cpu_cores,
        ram_mb=host.ram_mb,
        disk_total_mb=host.disk_total_mb,
        provider=host.provider,
        region=host.region,
        environment=host.environment,
        risk_level=host.risk_level,
        tags=list(host.tags or []),
        notes=host.notes,
        last_seen_at=host.last_seen_at.isoformat() if host.last_seen_at else None,
        disabled_at=host.disabled_at.isoformat() if host.disabled_at else None,
        created_at=host.created_at.isoformat() if host.created_at else "",
        updated_at=host.updated_at.isoformat() if host.updated_at else "",
    )


# --------------------------------------------------------------------------- #
# List
# --------------------------------------------------------------------------- #


@router.get("", response_model=list[HostOut])
def list_hosts(
    user: CurrentUser,
    include_disabled: bool = False,
) -> list[HostOut]:
    rows = _service().list_hosts(include_disabled=include_disabled)
    return [_to_out(r) for r in rows]


# --------------------------------------------------------------------------- #
# Get
# --------------------------------------------------------------------------- #


@router.get("/{host_id}", response_model=HostOut)
def get_host(host_id: str, user: CurrentUser) -> HostOut:
    row = _service().get(host_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="host not found"
        )
    return _to_out(row)


# --------------------------------------------------------------------------- #
# Create
# --------------------------------------------------------------------------- #


@router.post(
    "", response_model=HostOut, status_code=status.HTTP_201_CREATED
)
def create_host(
    payload: HostCreate,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> HostOut:
    try:
        host = _service().create(
            name=payload.name,
            hostname_or_ip=payload.hostname_or_ip,
            ssh_port=payload.ssh_port,
            username=payload.username,
            auth_method=payload.auth_method,
            actor_user_id=user.id,
            credential_id=payload.credential_id,
            sudo_mode=payload.sudo_mode,
            environment=payload.environment,
            provider=payload.provider,
            region=payload.region,
            tags=payload.tags,
            notes=payload.notes,
        )
    except HostServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return _to_out(host)


# --------------------------------------------------------------------------- #
# Update (partial)
# --------------------------------------------------------------------------- #


@router.patch("/{host_id}", response_model=HostOut)
def update_host(
    host_id: str,
    payload: HostUpdate,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> HostOut:
    update_data = payload.model_dump(exclude_unset=True)
    try:
        host = _service().update(
            host_id=host_id, actor_user_id=user.id, **update_data
        )
    except HostServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return _to_out(host)


# --------------------------------------------------------------------------- #
# Delete (soft)
# --------------------------------------------------------------------------- #


@router.delete("/{host_id}")
def delete_host(
    host_id: str,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict[str, str]:
    try:
        _service().delete(host_id=host_id, actor_user_id=user.id)
    except HostServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return {"status": "ok"}


__all__ = ["router"]
