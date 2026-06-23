import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Filter,
  Plus,
  RefreshCcw,
  Search,
  Server,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/lib/api";
import { HostApiError, listHosts, deleteHost } from "@/lib/hostsApi";
import {
  authMethodLabel,
  describeOs,
  environmentLabel,
  type Host,
} from "@/lib/hosts";

function environmentVariant(
  env: Host["environment"],
): "info" | "warning" | "destructive" {
  if (env === "production") return "destructive";
  if (env === "staging") return "warning";
  return "info";
}

function statusBadge(host: Host): { variant: "success" | "outline" | "destructive"; label: string } {
  if (host.disabled_at) return { variant: "destructive", label: "disabled" };
  if (!host.last_seen_at) return { variant: "outline", label: "never seen" };
  const last = new Date(host.last_seen_at).getTime();
  const ageHours = (Date.now() - last) / (1000 * 60 * 60);
  if (ageHours < 24) return { variant: "success", label: "online" };
  if (ageHours < 24 * 7) return { variant: "outline", label: "stale" };
  return { variant: "outline", label: "stale" };
}

export function HostsListPage() {
  const navigate = useNavigate();
  const [hosts, setHosts] = useState<Host[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showDisabled, setShowDisabled] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Host | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listHosts({ includeDisabled: showDisabled });
      setHosts(rows);
    } catch (err) {
      if (err instanceof HostApiError) {
        setError(err.detail);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to load hosts.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDisabled]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hosts;
    return hosts.filter((h) => {
      if (h.name.toLowerCase().includes(q)) return true;
      if (h.hostname_or_ip.toLowerCase().includes(q)) return true;
      if (h.username.toLowerCase().includes(q)) return true;
      if ((h.provider ?? "").toLowerCase().includes(q)) return true;
      if ((h.region ?? "").toLowerCase().includes(q)) return true;
      if (h.tags.some((t) => t.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [hosts, search]);

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteHost(pendingDelete.id);
      setPendingDelete(null);
      await refresh();
    } catch (err) {
      const msg =
        err instanceof HostApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to delete host.";
      setError(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Hosts</h2>
          <p className="text-sm text-muted-foreground">
            Your fleet of target VPS instances. Secrets are referenced by
            vault id; this page never displays plaintext credentials.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCcw className="h-4 w-4" /> Refresh
          </Button>
          <Button size="sm" onClick={() => navigate("/hosts/new")}>
            <Plus className="h-4 w-4" /> Add host
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load hosts</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Inventory</CardTitle>
            <CardDescription>
              {hosts.length} {hosts.length === 1 ? "host" : "hosts"} on file
              {showDisabled ? " (including disabled)" : ""}.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search name, IP, tag…"
                className="h-9 w-64 pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
            <Button
              variant={showDisabled ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowDisabled((v) => !v)}
            >
              <Filter className="h-4 w-4" />
              {showDisabled ? "Showing disabled" : "Hide disabled"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          ) : filtered.length === 0 ? (
            <EmptyHosts hasAny={hosts.length > 0} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Auth</TableHead>
                  <TableHead>OS</TableHead>
                  <TableHead>Env</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((host) => {
                  const status = statusBadge(host);
                  return (
                    <TableRow key={host.id}>
                      <TableCell>
                        <Link
                          to={`/hosts/${host.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {host.name}
                        </Link>
                        {host.tags.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {host.tags.slice(0, 3).map((tag) => (
                              <Badge key={tag} variant="outline" className="font-mono text-[10px]">
                                {tag}
                              </Badge>
                            ))}
                            {host.tags.length > 3 ? (
                              <span className="text-[10px] text-muted-foreground">
                                +{host.tags.length - 3}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {host.hostname_or_ip}:{host.ssh_port}
                      </TableCell>
                      <TableCell>{host.username}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {authMethodLabel(host.auth_method)}
                      </TableCell>
                      <TableCell className="text-xs">{describeOs(host)}</TableCell>
                      <TableCell>
                        <Badge variant={environmentVariant(host.environment)}>
                          {environmentLabel(host.environment)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/hosts/${host.id}`)}
                        >
                          Open <ArrowRight className="h-3 w-3" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bulk actions</CardTitle>
          <CardDescription>
            Run healthchecks or recipes across multiple hosts at once.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Activity className="h-4 w-4" /> Bulk healthcheck
          </span>
          <span>•</span>
          <span className="inline-flex items-center gap-1">
            <Server className="h-4 w-4" /> Bulk recipe run
          </span>
          <p className="w-full text-xs">
            (Implementation arrives in a later task. For now, use the host
            detail page to run a healthcheck on a single host.)
          </p>
        </CardContent>
      </Card>

      {pendingDelete ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <XCircle className="h-5 w-5 text-destructive" />
                Disable {pendingDelete.name}?
              </CardTitle>
              <CardDescription>
                Soft-delete keeps the audit trail but marks the host as
                disabled. Jobs in flight may still reference it.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? "Disabling…" : "Disable host"}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function EmptyHosts({ hasAny }: { hasAny: boolean }) {
  if (!hasAny) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
        <Server className="h-6 w-6" />
        <p>No hosts yet.</p>
        <Link to="/hosts/new" className="text-primary hover:underline">
          Add your first host
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1 py-10 text-center text-sm text-muted-foreground">
      <CheckCircle2 className="h-5 w-5" />
      <p>No hosts match your search.</p>
    </div>
  );
}
