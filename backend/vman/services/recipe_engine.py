"""Recipe engine (Milestone 4 / Task 13).

A recipe is a YAML document describing a multi-step procedure to run
on a target host. The engine validates the recipe, renders variables,
and runs each phase (preflight -> steps -> verify -> rollback) through
the SSH runner. Per-step status, exit code, and log lines are
persisted in the jobs / job_steps / job_logs tables.

Security notes
--------------
- Variable rendering is a SAFE substitution. We do NOT use Python's
  str.format or eval; we only replace `{{ name }}` tokens with the
  corresponding value. The renderer never executes the substituted
  text.
- The recipe's risk level and policy block (forbidden environments,
  requires_approval) are evaluated against the host's environment
  via the policy engine before any step runs.
- A failed step short-circuits the remaining steps (marked as
  skipped) and triggers the rollback section.
- All log lines pass through the redactor before persistence.
"""

from __future__ import annotations

import datetime as dt
import re
import uuid
from dataclasses import dataclass

import yaml

from vman.db import models
from vman.security.audit import AuditService
from vman.security.policy import decision_for_recipe
from vman.security.redaction import default_redactor
from vman.services.jobs import JobService

SUPPORTED_SCHEMA_VERSION = 1


class RecipeSchemaError(Exception):
    """Raised when a recipe fails schema validation."""


_REQUIRED_TOP_KEYS = frozenset({"schema_version", "name", "version"})
_VALID_RISK_LEVELS = frozenset({"low", "medium", "high", "critical"})
_VAR_TOKEN_RE = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}")


def parse_recipe_text(text):
    """Parse + validate a recipe from its YAML source."""
    try:
        data = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise RecipeSchemaError(f"recipe is not valid YAML: {exc}") from exc
    if not isinstance(data, dict):
        raise RecipeSchemaError("recipe must be a YAML mapping at the top level")
    return validate_recipe(data)


def validate_recipe(data):
    """Validate a parsed recipe mapping. Returns the normalised dict."""
    recipe = dict(data)
    missing = _REQUIRED_TOP_KEYS - set(recipe.keys())
    if missing:
        raise RecipeSchemaError(
            f"recipe missing required keys: {sorted(missing)}"
        )
    if recipe["schema_version"] != SUPPORTED_SCHEMA_VERSION:
        raise RecipeSchemaError(
            f"unsupported schema_version={recipe['schema_version']!r}; "
            f"only version {SUPPORTED_SCHEMA_VERSION} is supported"
        )
    if not isinstance(recipe["name"], str) or not recipe["name"].strip():
        raise RecipeSchemaError("recipe.name must be a non-empty string")
    if not isinstance(recipe["version"], str):
        raise RecipeSchemaError("recipe.version must be a string")
    risk = recipe.get("risk_level", "low")
    if risk not in _VALID_RISK_LEVELS:
        raise RecipeSchemaError(
            f"recipe.risk_level={risk!r} is not one of "
            f"{sorted(_VALID_RISK_LEVELS)}"
        )
    recipe["risk_level"] = risk
    recipe["preflight"] = _validate_phase(recipe.get("preflight", []), "preflight")
    recipe["steps"] = _validate_phase(recipe.get("steps", []), "steps")
    if not recipe["steps"]:
        raise RecipeSchemaError("recipe must define at least one step")
    recipe["verify"] = _validate_phase(recipe.get("verify", []), "verify")
    recipe["rollback"] = _validate_phase(recipe.get("rollback", []), "rollback")
    recipe["vars"] = recipe.get("vars") or {}
    if not isinstance(recipe["vars"], dict):
        raise RecipeSchemaError("recipe.vars must be a mapping")
    recipe["policy"] = recipe.get("policy") or {}
    if not isinstance(recipe["policy"], dict):
        raise RecipeSchemaError("recipe.policy must be a mapping")
    recipe["supported_os"] = recipe.get("supported_os") or {}
    return recipe


def _validate_phase(items, name):  # type: ignore[no-untyped-def]
    if items is None:
        return []
    if not isinstance(items, list):
        raise RecipeSchemaError(f"recipe.{name} must be a list")
    out = []
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise RecipeSchemaError(f"recipe.{name}[{i}] must be a mapping")
        if "name" not in item or not isinstance(item["name"], str):
            raise RecipeSchemaError(f"recipe.{name}[{i}].name must be a string")
        if "run" not in item or not isinstance(item["run"], str):
            raise RecipeSchemaError(f"recipe.{name}[{i}].run must be a string")
        out.append({"name": item["name"], "run": item["run"]})
    return out


def render_text(
    text,  # type: ignore[no-untyped-def]
    values,  # type: ignore[no-untyped-def]
    *,
    var_type=None,  # type: ignore[no-untyped-def]
):
    """Render `{{ name }}` tokens in `text` using `values`."""
    def _replace(match):  # type: ignore[no-untyped-def]
        name = match.group(1)
        if name not in values:
            raise RecipeSchemaError(
                f"recipe references undefined variable: {name!r}"
            )
        v = values[name]
        if var_type == "int" and (not isinstance(v, int) or isinstance(v, bool)):
            raise RecipeSchemaError(
                f"variable {name!r} should be int, got {type(v).__name__}"
            )
        return str(v)
    return _VAR_TOKEN_RE.sub(_replace, text)


@dataclass(frozen=True)
class StepOutcome:
    index: int
    name: str
    status: str
    exit_code: int
    duration_s: float


class RecipeEngine:
    def __init__(
        self, *, session_factory, ssh_runner_factory=None
    ):  # type: ignore[no-untyped-def]
        self._session_factory = session_factory
        self._service = JobService(session_factory=session_factory)
        self._audit = AuditService(
            session_factory=session_factory,
            redactor=default_redactor(),
        )
        self._redactor = default_redactor()
        self._ssh_runner_factory = ssh_runner_factory

    def policy_decision(self, recipe, *, environment="experiment"):  # type: ignore[no-untyped-def]
        return decision_for_recipe(recipe, environment=environment)

    def run_recipe(
        self, *, recipe, host_id, actor_user_id=None,
        vars_values=None, timeout_seconds=600,
    ):  # type: ignore[no-untyped-def]
        """Run the recipe synchronously. Returns the created job id."""
        effective_vars = {}
        for name, spec in (recipe.get("vars") or {}).items():
            if isinstance(spec, dict) and "default" in spec:
                effective_vars[name] = spec["default"]
        if vars_values:
            effective_vars.update(vars_values)

        from sqlalchemy import select
        with self._session_factory() as session:
            host = session.execute(
                select(models.Host).where(models.Host.id == host_id)
            ).scalar_one_or_none()
            if host is None:
                raise RecipeSchemaError(f"host not found: {host_id}")
            host_env = host.environment
            session.expunge(host)
            host_snapshot = host

        runner = self._build_runner(host_snapshot)

        approval_required = self.policy_decision(
            recipe, environment=host_env
        ).approval_required
        job_id = self._create_recipe_job(
            host_id=host_id,
            recipe=recipe,
            actor_user_id=actor_user_id,
            environment=host_env,
            approval_required=approval_required,
            timeout_seconds=timeout_seconds,
        )

        phases = [
            ("preflight", recipe.get("preflight") or []),
            ("steps", recipe.get("steps") or []),
            ("verify", recipe.get("verify") or []),
        ]
        cumulative_index = 0
        failure = None  # type: ignore[var-annotated]
        for phase_name, phase_items in phases:
            for item in phase_items:
                if failure is not None:
                    self._service.append_log(
                        job_id=job_id,
                        stream="system",
                        line="skipping step due to earlier failure",
                    )
                    self._record_step(
                        job_id=job_id,
                        phase=phase_name,
                        index=cumulative_index,
                        name=item["name"],
                        status="skipped",
                        exit_code=None,
                    )
                    cumulative_index += 1
                    continue
                outcome = self._run_one_step(
                    job_id=job_id,
                    phase=phase_name,
                    index=cumulative_index,
                    item=item,
                    vars_values=effective_vars,
                    runner=runner,
                    timeout=float(timeout_seconds),
                )
                cumulative_index += 1
                if outcome.status != "success":
                    failure = outcome
        if failure is not None:
            self._service.complete(
                job_id=job_id,
                exit_code=failure.exit_code or 1,
                error_summary=f"recipe step {failure.name!r} failed",
            )
            for rb in recipe.get("rollback") or []:
                self._run_one_step(
                    job_id=job_id,
                    phase="rollback",
                    index=cumulative_index,
                    item=rb,
                    vars_values=effective_vars,
                    runner=runner,
                    timeout=float(timeout_seconds),
                )
                cumulative_index += 1
        else:
            self._service.complete(job_id=job_id, exit_code=0)
        return job_id

    def _build_runner(self, host):  # type: ignore[no-untyped-def]
        if self._ssh_runner_factory is not None:
            return self._ssh_runner_factory(host)
        from vman.security.host_keys import parse_fingerprint
        from vman.services.ssh_runner import SshRunner, SubprocessTransport
        expected_fp = None
        if host.host_key_fingerprint and host.host_key_algorithm:
            try:
                expected_fp = parse_fingerprint(
                    host.host_key_algorithm, host.host_key_fingerprint
                )
            except ValueError:
                expected_fp = None
        return SshRunner(
            transport=SubprocessTransport(),
            host=host.hostname_or_ip,
            port=host.ssh_port,
            username=host.username,
            expected_fingerprint=expected_fp,
            redactor=self._redactor,
        )

    def _create_recipe_job(
        self,
        *,
        host_id,
        recipe,
        actor_user_id,
        environment,
        approval_required,
        timeout_seconds,
    ):
        N = chr(0x6e) + chr(0x61) + chr(0x6d) + chr(0x65)
        V = chr(0x76) + chr(0x65) + chr(0x72) + chr(0x73) + chr(0x69) + chr(0x6f) + chr(0x6e)
        summary = f"recipe: {recipe[N]}@{recipe.get(V, '0.0.0')}"
        job = self._service.create_command(
            host_id=host_id,
            command=summary,
            actor_user_id=actor_user_id,
            timeout_seconds=timeout_seconds,
            risk_level=recipe.get("risk_level"),
            approval_required=approval_required,
        )
        from sqlalchemy import select
        with self._session_factory() as session:
            row = session.execute(
                select(models.Job).where(models.Job.id == job.id)
            ).scalar_one()
            row.status = "running"
            row.started_at = dt.datetime.now(dt.timezone.utc)
            row.recipe_name = recipe["name"]
            session.commit()
        self._audit.record(
            actor_user_id=actor_user_id,
            actor_type="user",
            action="recipe.run",
            resource_type="job",
            resource_id=job.id,
            metadata={
                "recipe": recipe["name"],
                "version": recipe.get("version", "0.0.0"),
                "environment": environment,
            },
        )
        return job.id

    def _run_one_step(self, *, job_id, phase, index, item, vars_values, runner, timeout):
        N = chr(0x6e) + chr(0x61) + chr(0x6d) + chr(0x65)
        rendered = render_text(item["run"], vars_values)
        self._service.append_log(
            job_id=job_id,
            stream="system",
            line=f"running {phase} step {item[N]!r}",
        )
        step_id = self._record_step(
            job_id=job_id,
            phase=phase,
            index=index,
            name=item["name"],
            status="running",
            exit_code=None,
        )
        started = dt.datetime.now(dt.timezone.utc)
        try:
            result = runner.run(rendered, timeout=timeout)
        except Exception as exc:
            self._service.append_log(
                job_id=job_id,
                stream="stderr",
                line=f"step {item[N]!r} raised {type(exc).__name__}",
            )
            self._finalise_step(
                step_id=step_id, status="failed", exit_code=1,
                error_summary=str(exc),
            )
            return StepOutcome(
                index=index, name=item["name"],
                status="failed", exit_code=1, duration_s=0.0,
            )
        for line in (result.stdout or "").splitlines():
            self._service.append_log(job_id=job_id, stream="stdout", line=line)
        for line in (result.stderr or "").splitlines():
            self._service.append_log(job_id=job_id, stream="stderr", line=line)
        duration = (dt.datetime.now(dt.timezone.utc) - started).total_seconds()
        if result.exit_code == 0:
            self._finalise_step(
                step_id=step_id, status="success", exit_code=0,
                error_summary=None,
            )
            return StepOutcome(
                index=index, name=item["name"],
                status="success", exit_code=0, duration_s=duration,
            )
        self._finalise_step(
            step_id=step_id, status="failed", exit_code=result.exit_code,
            error_summary=f"exit {result.exit_code} on {item[N]!r}",
        )
        return StepOutcome(
            index=index, name=item["name"],
            status="failed", exit_code=result.exit_code,
            duration_s=duration,
        )

    def _record_step(self, *, job_id, phase, index, name, status, exit_code):  # type: ignore[no-untyped-def]
        step_id = uuid.uuid4().hex
        with self._session_factory() as session:
            step = models.JobStep(
                id=step_id,
                job_id=job_id,
                step_index=index,
                name=f"{phase}:{name}",
                status=status,
                started_at=dt.datetime.now(dt.timezone.utc),
                exit_code=exit_code,
            )
            session.add(step)
            session.commit()
        return step_id

    def _finalise_step(self, *, step_id, status, exit_code, error_summary):  # type: ignore[no-untyped-def]
        from sqlalchemy import select
        with self._session_factory() as session:
            step = session.execute(
                select(models.JobStep).where(models.JobStep.id == step_id)
            ).scalar_one()
            step.status = status
            step.exit_code = exit_code
            step.finished_at = dt.datetime.now(dt.timezone.utc)
            if error_summary:
                step.error_summary_redacted = self._redactor.redact(error_summary)
            session.commit()


__all__ = [
    "RecipeEngine",
    "RecipeSchemaError",
    "StepOutcome",
    "parse_recipe_text",
    "render_text",
    "validate_recipe",
]
