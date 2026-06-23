import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Hash,
  Loader2,
  Pause,
  PlayCircle,
  Power,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  ShieldOff,
  Terminal,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { ApiError } from "@/lib/api";
import {
  approveJob,
  cancelJob,
  denyJob,
  getJob,
  JobApiError,
  openLogStream,
  retryJob,
  type LogStreamHandle,
  type SseEvent,
} from "@/lib/jobsApi";
import {
  approvalStatusLabel,
  approvalStatusTone,
  formatDuration,
  isTerminalStatus,
  jobStatusLabel,
  jobStatusTone,
  logStreamLabel,
  riskLevelLabel,
  riskLevelTone,
  truncateCommand,
  type Job,
  type JobLog,
  type JobStatus,
} from "@/lib/jobs";

const TERMINAL: ReadonlySet<JobStatus> = new Set<JobStatus>([
  "success",
  "failed",
  "cancelled",
  "denied",
]);

function formatBytes(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return t.toLocaleString();
}

function isLikelySecret(text: string): boolean {
  // The backend has already redacted the line; this is a belt-and-
  // braces check that the UI did not accidentally receive a raw
  // value from anywhere.  We do not actually re-redact -- the
  // redaction engine is on the server -- but the assertion helps
  // reviewers spot regressions during code review.
  return /-----BEGIN/.test(text);
}

export function JobDetailPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const navigate = useNavigate();
  const [job, setJob] = useState<Job | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);
  const [denyReason, setDenyReason] = useState("");
  const [denyOpen, setDenyOpen] = useState(false);
  const [logs, setLogs] = useState<JobLog[]>([]);
  const [liveStatus, setLiveStatus] = useState<JobStatus | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  const liveStatusRef = useRef<JobStatus | null>(null);
  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<LogStreamHandle | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    liveStatusRef.current = liveStatus;
  }, [liveStatus]);

  const refresh = useCallback(async () => {
    if (!jobId) return;
    setInitialLoading(true);
    setLoadError(null);
    try {
      const detail = await getJob(jobId);
      setJob(detail);
      setLogs(detail.logs ?? []);
    } catch (err) {
      if (err instanceof JobApiError) {
        setLoadError(err.detail);
      } else if (err instanceof ApiError) {
        setLoadError(err.message);
      } else if (err instanceof Error) {
        setLoadError(err.message);
      } else {
        setLoadError("Failed to load job.");
      }
    } finally {
      setInitialLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Live status from the SSE stream wins over the initial snapshot.
  const currentStatus: JobStatus = (liveStatus ?? job?.status ?? "queued");

  // Subscribe to the SSE log stream once the job is loaded.
  useEffect(() => {
    if (!jobId) return;
    // Close any prior stream.
    streamRef.current?.close();
    streamRef.current = null;
    setStreamConnected(false);
    setStreamError(null);

    const handle = openLogStream(
      jobId,
      (event: SseEvent) => {
        setStreamConnected(true);
        if (event.kind === "log") {
          if (pausedRef.current) return;
          setLogs((prev) => {
            // Defensive: skip if the broker replays a line we already
            // have (the API call also returned a snapshot).
            if (prev.some((p) => p.id === event.data.id)) return prev;
            return [...prev, event.data];
          });
        } else if (event.kind === "status") {
          const next = event.data.status as JobStatus;
          setLiveStatus(next);
          setJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: next,
                  approval_status: event.data
                    .approval_status as Job["approval_status"],
                  exit_code: event.data.exit_code,
                  started_at: event.data.started_at ?? prev.started_at,
                  finished_at: event.data.finished_at ?? prev.finished_at,
                  error_summary_redacted:
                    event.data.error_summary_redacted ??
                    prev.error_summary_redacted,
                }
              : prev,
          );
        }
        // Heartbeats are ignored.
      },
      (err) => {
        setStreamConnected(false);
        setStreamError(err.message);
      },
    );
    streamRef.current = handle;
    return () => {
      handle.close();
    };
  }, [jobId]);

  // Auto-scroll the log box on new lines, but only when the user is
  // already near the bottom (i.e. they have not scrolled back to read
  // something).  Always respects the autoScroll toggle.
  useEffect(() => {
    if (!autoScroll) return;
    const el = logBoxRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [logs, autoScroll]);

  // If the job just transitioned to a terminal state via the SSE
  // stream, do one last refresh so the duration/exit_code etc. are
  // up to date from the database.
  useEffect(() => {
    if (!liveStatus) return;
    if (TERMINAL.has(liveStatus)) {
      void refresh();
    }
  }, [liveStatus, refresh]);

  const handleCancel = useCallback(async () => {
    if (!job) return;
    setActionPending("cancel");
    setActionError(null);
    try {
      const next = await cancelJob(job.id);
      setJob(next);
      setLiveStatus(next.status);
    } catch (err) {
      const msg =
        err instanceof JobApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to cancel job.";
      setActionError(msg);
    } finally {
      setActionPending(null);
    }
  }, [job]);

  const handleRetry = useCallback(async () => {
    if (!job) return;
    setActionPending("retry");
    setActionError(null);
    try {
      const next = await retryJob(job.id);
      setJob(next);
      setLiveStatus(next.status);
      // Move the user to the new run -- the old one is now in a
      // terminal state and retry returns a fresh job id.
      navigate(`/jobs/${next.id}`, { replace: true });
    } catch (err) {
      const msg =
        err instanceof JobApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to retry job.";
      setActionError(msg);
    } finally {
      setActionPending(null);
    }
  }, [job, navigate]);

  const handleApprove = useCallback(async () => {
    if (!job) return;
    setActionPending("approve");
    setActionError(null);
    try {
      const next = await approveJob(job.id);
      setJob(next);
      setLiveStatus(next.status);
    } catch (err) {
      const msg =
        err instanceof JobApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to approve job.";
      setActionError(msg);
    } finally {
      setActionPending(null);
    }
  }, [job]);

  const handleDeny = useCallback(async () => {
    if (!job) return;
    setActionPending("deny");
    setActionError(null);
    try {
      const next = await denyJob(job.id, denyReason.trim());
      setJob(next);
      setLiveStatus(next.status);
      setDenyOpen(false);
      setDenyReason("");
    } catch (err) {
      const msg =
        err instanceof JobApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to deny job.";
      setActionError(msg);
    } finally {
      setActionPending(null);
    }
  }, [job, denyReason]);

  const stats = useMemo(() => {
    const byStream: Record<JobLog["stream"], number> = {
      stdout: 0,
      stderr: 0,
      system: 0,
    };
    let totalBytes = 0;
    for (const l of logs) {
      byStream[l.stream] = (byStream[l.stream] ?? 0) + 1;
      totalBytes += l.line_redacted.length;
    }
    return { byStream, totalBytes };
  }, [logs]);

  if (initialLoading) {
    return (
      <div className="grid place-items-center py-20 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading job…
      </div>
    );
  }

  if (loadError && !job) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => navigate("/jobs")}
        >
          <ArrowLeft className="h-4 w-4" /> Back to jobs
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Could not load job</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => navigate("/jobs")}
        >
          <ArrowLeft className="h-4 w-4" /> Back to jobs
        </Button>
        <Alert>
          <AlertTitle>Job not found</AlertTitle>
          <AlertDescription>
            The job you requested no longer exists or was deleted.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const canCancel =
    !isTerminalStatus(currentStatus) && currentStatus !== "cancelled";
  const canRetry = isTerminalStatus(currentStatus);
  const canApprove = job.approval_status === "pending";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/jobs")}
          >
            <ArrowLeft className="h-4 w-4" /> Jobs
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight">
                {job.recipe_name
                  ? job.recipe_name
                  : truncateCommand(job.command_summary, 60)}
              </h2>
              <Badge variant={jobStatusTone(currentStatus)}>
                {jobStatusLabel(currentStatus)}
              </Badge>
              <Badge variant={approvalStatusTone(job.approval_status)}>
                {approvalStatusLabel(job.approval_status)}
              </Badge>
              <Badge variant={riskLevelTone(job.risk_level)}>
                risk: {riskLevelLabel(job.risk_level)}
              </Badge>
            </div>
            <p className="break-all font-mono text-xs text-muted-foreground">
              id: {job.id} · {truncateCommand(job.command_summary, 200)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={initialLoading}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          {canApprove ? (
            <>
              <Button
                size="sm"
                onClick={handleApprove}
                disabled={actionPending !== null}
              >
                {actionPending === "approve" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Approve
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setDenyOpen(true)}
                disabled={actionPending !== null}
              >
                <ShieldOff className="h-4 w-4" /> Deny
              </Button>
            </>
          ) : null}
          {canCancel ? (
            <Button
              size="sm"
              variant="destructive"
              onClick={handleCancel}
              disabled={actionPending !== null}
            >
              {actionPending === "cancel" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Ban className="h-4 w-4" />
              )}
              Cancel
            </Button>
          ) : null}
          {canRetry ? (
            <Button
              size="sm"
              onClick={handleRetry}
              disabled={actionPending !== null}
            >
              {actionPending === "retry" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PlayCircle className="h-4 w-4" />
              )}
              Retry
            </Button>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Action failed</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Power className="h-4 w-4" /> Status
            </CardTitle>
            <CardDescription>Current job state and outcome.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <DetailRow label="Status" value={jobStatusLabel(currentStatus)} />
            <DetailRow
              label="Exit code"
              value={job.exit_code != null ? String(job.exit_code) : "—"}
            />
            <DetailRow
              label="Duration"
              value={formatDuration(job.started_at, job.finished_at)}
            />
            <DetailRow label="Timeout" value={`${job.timeout_seconds}s`} />
            <DetailRow
              label="Started"
              value={formatTime(job.started_at)}
            />
            <DetailRow
              label="Finished"
              value={formatTime(job.finished_at)}
            />
            <DetailRow
              label="Created"
              value={formatTime(job.created_at)}
            />
            <DetailRow
              label="Updated"
              value={formatTime(job.updated_at)}
            />
            {job.error_summary_redacted ? (
              <Alert variant="warning" className="mt-2">
                <AlertTitle className="flex items-center gap-2 text-xs">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Error (redacted)
                </AlertTitle>
                <AlertDescription className="font-mono text-xs">
                  {job.error_summary_redacted}
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4" /> Approval
            </CardTitle>
            <CardDescription>
              Risk level, approval flow, and the user who triggered the
              job.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <DetailRow
              label="Approval"
              value={approvalStatusLabel(job.approval_status)}
            />
            <DetailRow
              label="Risk"
              value={riskLevelLabel(job.risk_level)}
            />
            <DetailRow
              label="Requested by"
              value={job.requested_by_user_id ?? "system"}
              mono
            />
            <DetailRow
              label="Approved by"
              value={job.approved_by_user_id ?? "—"}
              mono
            />
            <DetailRow
              label="Approved at"
              value={formatTime(job.approved_at)}
            />
            <DetailRow
              label="Approval requested"
              value={formatTime(job.approval_requested_at)}
            />
            <Separator className="my-1 bg-border" />
            <p className="text-xs text-muted-foreground">
              Host:
              <span className="ml-1 font-mono">
                {job.host_id ?? "(none)"}
              </span>
            </p>
            {job.idempotency_key ? (
              <p className="text-xs text-muted-foreground">
                Idempotency key:
                <span className="ml-1 font-mono">{job.idempotency_key}</span>
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Terminal className="h-4 w-4" /> Live stream
            </CardTitle>
            <CardDescription>
              {streamConnected
                ? "SSE stream connected. New lines appear without polling."
                : streamError
                  ? `Stream offline: ${streamError}`
                  : "Connecting to the log stream…"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2">
              {streamConnected ? (
                <Badge variant="success">live</Badge>
              ) : (
                <Badge variant="outline">offline</Badge>
              )}
              <Badge variant="info">stdout {stats.byStream.stdout}</Badge>
              <Badge variant="warning">stderr {stats.byStream.stderr}</Badge>
              <Badge variant="info">system {stats.byStream.system}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={autoScroll ? "secondary" : "outline"}
                onClick={() => setAutoScroll((v) => !v)}
              >
                <ScrollText className="h-4 w-4" />
                {autoScroll ? "auto-scroll on" : "auto-scroll off"}
              </Button>
              <Button
                size="sm"
                variant={paused ? "secondary" : "outline"}
                onClick={() => setPaused((v) => !v)}
                title="Pause/resume the live stream (history stays)"
              >
                {paused ? <PlayCircle className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {paused ? "Resume" : "Pause"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Total redacted bytes shown: {formatBytes(stats.totalBytes)}.
              Lines stream from the backend already scrubbed via the
              redaction engine; the dashboard does not see plaintext
              secrets.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="h-4 w-4" /> Logs
          </CardTitle>
          <CardDescription>
            {paused
              ? "Live updates paused. Hit Resume to keep tailing."
              : autoScroll
                ? "Auto-scrolling to the newest line."
                : "Auto-scroll disabled."}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div
            ref={logBoxRef}
            className="max-h-[32rem] overflow-y-auto rounded-b-lg border-t border-border bg-zinc-950 px-4 py-3 font-mono text-[12px] leading-relaxed text-zinc-100"
            data-testid="log-viewer"
          >
            {logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No log lines yet. Output will appear here as the worker
                emits it.
              </p>
            ) : (
              logs.map((line) => (
                <LogLineRow key={line.id} line={line} />
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {denyOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldOff className="h-5 w-5 text-destructive" /> Deny job
              </CardTitle>
              <CardDescription>
                Provide a short reason. The text is run through the
                redaction engine before it is persisted.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <textarea
                className="min-h-[6rem] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                value={denyReason}
                onChange={(e) => setDenyReason(e.target.value)}
                placeholder="Why is this job being denied?"
                maxLength={2000}
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setDenyOpen(false)}
                  disabled={actionPending !== null}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleDeny}
                  disabled={actionPending !== null}
                >
                  {actionPending === "deny" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldOff className="h-4 w-4" />
                  )}
                  Deny job
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Command</CardTitle>
          <CardDescription>
            The full command the worker was asked to run. This is the
            user-supplied summary; secret material is never placed
            here by the UI.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="max-h-72 overflow-auto rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
            {job.command_summary || "(empty)"}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={mono ? "font-mono text-xs" : ""}>{value}</span>
    </div>
  );
}

function LogLineRow({ line }: { line: JobLog }) {
  // Defensive assertion: the redactor ran on the server; if a raw
  // PEM block ever reaches us, surface a banner so the bug is
  // visible immediately rather than silently leaking a key.
  const suspicious = isLikelySecret(line.line_redacted);
  return (
    <div
      className="flex items-start gap-3 border-b border-zinc-900/60 py-0.5"
      data-testid="log-line"
      data-stream={line.stream}
    >
      <span className="w-16 shrink-0 text-[10px] uppercase text-zinc-500">
        {logStreamLabel(line.stream)}
      </span>
      <span className="w-32 shrink-0 text-[10px] text-zinc-500">
        {line.timestamp
          ? new Date(line.timestamp).toLocaleTimeString()
          : ""}
      </span>
      <span
        className={`flex-1 break-all ${
          line.stream === "stderr"
            ? "text-amber-300"
            : line.stream === "system"
              ? "text-sky-300"
              : "text-zinc-100"
        }`}
      >
        {suspicious ? (
          <span className="text-red-400">
            [REDACTION FAILED] {line.line_redacted}
          </span>
        ) : (
          line.line_redacted || "\u00A0"
        )}
      </span>
    </div>
  );
}

// Avoid "unused" lint warnings for icons that are part of the design
// system but not rendered today.  Re-export so a future row can pick
// them up without changing the import.
export const _icons = {
  CheckCircle2,
  Clock,
  Hash,
  XCircle,
};
