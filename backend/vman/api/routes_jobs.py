"""Job HTTP routes (Milestone 3 / Task 11)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from vman.api.deps import CurrentUser
from vman.db import models
from vman.db.session import get_sessionmaker
from vman.security.csrf import require_csrf
from vman.services.jobs import (
    JobConflictError,
    JobNotFoundError,
    JobService,
)

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _service() -> JobService:
    return JobService(session_factory=get_sessionmaker())


def _job_to_out(job: models.Job) -> dict:
    return {
        "id": job.id,
        "host_id": job.host_id,
        "recipe_name": job.recipe_name,
        "command_summary": job.command_summary,
        "requested_by_user_id": job.requested_by_user_id,
        "status": job.status,
        "risk_level": job.risk_level,
        "approval_status": job.approval_status,
        "approval_requested_at": (
            job.approval_requested_at.isoformat()
            if job.approval_requested_at
            else None
        ),
        "approved_by_user_id": job.approved_by_user_id,
        "approved_at": (
            job.approved_at.isoformat() if job.approved_at else None
        ),
        "started_at": (
            job.started_at.isoformat() if job.started_at else None
        ),
        "finished_at": (
            job.finished_at.isoformat() if job.finished_at else None
        ),
        "timeout_seconds": job.timeout_seconds,
        "exit_code": job.exit_code,
        "error_summary_redacted": job.error_summary_redacted,
        "idempotency_key": job.idempotency_key,
        "created_at": job.created_at.isoformat() if job.created_at else "",
        "updated_at": job.updated_at.isoformat() if job.updated_at else "",
    }


# --------------------------------------------------------------------------- #
# Schemas
# --------------------------------------------------------------------------- #


class CommandJobCreate(BaseModel):
    host_id: str = Field(..., min_length=1, max_length=64)
    command: str = Field(..., min_length=1, max_length=2048)
    timeout_seconds: int = Field(300, ge=1, le=86400)
    risk_level: str | None = Field(default=None, max_length=16)
    approval_required: bool = False
    idempotency_key: str | None = Field(default=None, max_length=128)


class DenyPayload(BaseModel):
    reason: str = Field("", max_length=2048)


# --------------------------------------------------------------------------- #
# List
# --------------------------------------------------------------------------- #


@router.get("")
def list_jobs(
    user: CurrentUser,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    host_id: str | None = Query(default=None, max_length=64),
    status_filter: str | None = Query(default=None, alias="status"),
) -> list[dict]:
    rows = _service().list_jobs(
        limit=limit, offset=offset, host_id=host_id, status=status_filter
    )
    return [_job_to_out(r) for r in rows]


# --------------------------------------------------------------------------- #
# Get
# --------------------------------------------------------------------------- #


@router.get("/{job_id}")
def get_job(job_id: str, user: CurrentUser) -> dict:
    job = _service().get(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="job not found"
        )
    out = _job_to_out(job)
    out["logs"] = [
        {
            "id": log.id,
            "stream": log.stream,
            "line_redacted": log.line_redacted,
            "line_hash": log.line_hash,
            "timestamp": log.timestamp.isoformat() if log.timestamp else "",
        }
        for log in _service().list_logs(job.id, limit=500)
    ]
    return out


@router.get("/{job_id}/logs")
def get_job_logs(
    job_id: str,
    user: CurrentUser,
    limit: int = Query(1000, ge=1, le=5000),
) -> list[dict]:
    job = _service().get(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="job not found"
        )
    return [
        {
            "id": log.id,
            "stream": log.stream,
            "line_redacted": log.line_redacted,
            "line_hash": log.line_hash,
            "timestamp": log.timestamp.isoformat() if log.timestamp else "",
        }
        for log in _service().list_logs(job_id, limit=limit)
    ]


# --------------------------------------------------------------------------- #
# Create
# --------------------------------------------------------------------------- #


@router.post(
    "/command", status_code=status.HTTP_201_CREATED
)
def create_command_job(
    payload: CommandJobCreate,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict:
    job = _service().create_command(
        host_id=payload.host_id,
        command=payload.command,
        actor_user_id=user.id,
        timeout_seconds=payload.timeout_seconds,
        risk_level=payload.risk_level,
        approval_required=payload.approval_required,
        idempotency_key=payload.idempotency_key,
    )
    return _job_to_out(job)


# --------------------------------------------------------------------------- #
# Cancel / retry
# --------------------------------------------------------------------------- #


@router.post("/{job_id}/cancel")
def cancel_job(
    job_id: str,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict:
    try:
        job = _service().cancel(job_id=job_id, actor_user_id=user.id)
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return _job_to_out(job)


@router.post("/{job_id}/retry", status_code=status.HTTP_201_CREATED)
def retry_job(
    job_id: str,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict:
    try:
        job = _service().retry(job_id=job_id, actor_user_id=user.id)
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except JobConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return _job_to_out(job)


# --------------------------------------------------------------------------- #
# Approve / deny
# --------------------------------------------------------------------------- #


@router.post("/{job_id}/approve")
def approve_job(
    job_id: str,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict:
    try:
        job = _service().approve(job_id=job_id, actor_user_id=user.id)
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except JobConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return _job_to_out(job)


@router.post("/{job_id}/deny")
def deny_job(
    job_id: str,
    payload: DenyPayload,
    user: CurrentUser,
    _csrf: None = Depends(require_csrf),
) -> dict:
    try:
        job = _service().deny(
            job_id=job_id,
            actor_user_id=user.id,
            reason=payload.reason,
        )
    except JobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except JobConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    return _job_to_out(job)


__all__ = ["router"]
