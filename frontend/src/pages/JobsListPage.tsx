import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Filter,
  Loader2,
  RefreshCcw,
  Search,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/lib/api";
import { JobApiError, listJobs } from "@/lib/jobsApi";
import {
  approvalStatusLabel,
  approvalStatusTone,
  formatDuration,
  isTerminalStatus,
  jobStatusLabel,
  jobStatusTone,
  type Job,
  type JobStatus,
  riskLevelLabel,
  riskLevelTone,
  truncateCommand,
} from "@/lib/jobs";

const STATUS_FILTERS: { value: "" | JobStatus; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "queued", label: "queued" },
  { value: "running", label: "running" },
  { value: "success", label: "success" },
  { value: "failed", label: "failed" },
  { value: "cancelled", label: "cancelled" },
  { value: "denied", label: "denied" },
];

export function JobsListPage() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | JobStatus>("");
  // Bump the in-flight id so a slow request cannot overwrite a fresh
  // one.  This is what makes the auto-refresh safe.
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listJobs({
        limit: 200,
        status: statusFilter || undefined,
      });
      setJobs(rows);
    } catch (err) {
      if (err instanceof JobApiError) {
        setError(err.detail);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to load jobs.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, refreshTick]);

  // Auto-refresh every 5s when at least one job is non-terminal, so
  // the list keeps up with the worker without the user clicking
  // anything.  When everything is finished we still let the user
  // pull a refresh, just not on a timer.
  useEffect(() => {
    const hasActive = jobs.some((j) => !isTerminalStatus(j.status));
    if (!hasActive) return;
    const handle = window.setInterval(() => {
      setRefreshTick((t) => t + 1);
    }, 5000);
    return () => window.clearInterval(handle);
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((j) => {
      if (j.id.toLowerCase().includes(q)) return true;
      if (j.command_summary.toLowerCase().includes(q)) return true;
      if ((j.recipe_name ?? "").toLowerCase().includes(q)) return true;
      if ((j.host_id ?? "").toLowerCase().includes(q)) return true;
      if ((j.status ?? "").toLowerCase().includes(q)) return true;
      return false;
    });
  }, [jobs, search]);

  const counts = useMemo(() => {
    const c: Record<JobStatus | "total", number> = {
      total: jobs.length,
      queued: 0,
      running: 0,
      success: 0,
      failed: 0,
      cancelled: 0,
      denied: 0,
    };
    for (const j of jobs) c[j.status] += 1;
    return c;
  }, [jobs]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Jobs</h2>
          <p className="text-sm text-muted-foreground">
            Every command, recipe, and healthcheck VMAN has dispatched.
            Log output is redacted before it leaves the backend; the
            dashboard never sees plaintext credentials.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCcw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Activity className="h-3.5 w-3.5" />
        <span>Total: {counts.total}</span>
        <span>•</span>
        <span>running: {counts.running}</span>
        <span>•</span>
        <span>queued: {counts.queued}</span>
        <span>•</span>
        <span>success: {counts.success}</span>
        <span>•</span>
        <span>failed: {counts.failed}</span>
        <span>•</span>
        <span>cancelled: {counts.cancelled}</span>
        <span>•</span>
        <span>denied: {counts.denied}</span>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load jobs</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">All jobs</CardTitle>
            <CardDescription>
              Click a job to inspect its logs, retry it, or cancel it.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search id, command, recipe…"
                className="h-9 w-64 pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
            <Select
              className="h-9 w-44"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter((e.target.value || "") as "" | JobStatus)
              }
              options={STATUS_FILTERS}
            />
            <Button
              variant={statusFilter ? "secondary" : "outline"}
              size="sm"
              onClick={() => setStatusFilter((s) => (s ? "" : "running"))}
              title="Toggle to show only running jobs"
            >
              <Filter className="h-4 w-4" />
              {statusFilter === "running" ? "Running only" : "All"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading jobs…
            </p>
          ) : filtered.length === 0 ? (
            <EmptyJobs
              hasAny={jobs.length > 0}
              hasFilter={Boolean(search || statusFilter)}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Command / recipe</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">
                      {job.id.slice(0, 8)}…
                    </TableCell>
                    <TableCell>
                      <Link
                        to={`/jobs/${job.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {job.recipe_name
                          ? job.recipe_name
                          : truncateCommand(job.command_summary, 60)}
                      </Link>
                      {job.recipe_name ? (
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {truncateCommand(job.command_summary, 80)}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant={jobStatusTone(job.status)}>
                        {jobStatusLabel(job.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={approvalStatusTone(job.approval_status)}>
                        {approvalStatusLabel(job.approval_status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={riskLevelTone(job.risk_level)}>
                        {riskLevelLabel(job.risk_level)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDuration(job.started_at, job.finished_at)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {job.created_at
                        ? new Date(job.created_at).toLocaleString()
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/jobs/${job.id}`)}
                      >
                        Open <ArrowRight className="h-3 w-3" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function EmptyJobs({
  hasAny,
  hasFilter,
}: {
  hasAny: boolean;
  hasFilter: boolean;
}) {
  if (!hasAny) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
        <Activity className="h-6 w-6" />
        <p>No jobs yet.</p>
        <p className="text-xs">
          Jobs appear here as soon as you dispatch a command, run a
          recipe, or trigger a healthcheck from the host detail page.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1 py-10 text-center text-sm text-muted-foreground">
      {hasFilter ? (
        <>
          <CheckCircle2 className="h-5 w-5" />
          <p>No jobs match your filter.</p>
        </>
      ) : (
        <>
          <XCircle className="h-5 w-5" />
          <p>No jobs in this view.</p>
        </>
      )}
    </div>
  );
}
