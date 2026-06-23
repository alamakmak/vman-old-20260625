import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  KeyRound,
  Loader2,
  Power,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
  Zap,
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
  deleteHost,
  getHost,
  HostApiError,
  testConnection,
} from "@/lib/hostsApi";
import {
  authMethodLabel,
  environmentLabel,
  HOST_DETAIL_FIELD_LABELS,
  sudoModeLabel,
  type ConnectionTestResult,
  type Host,
} from "@/lib/hosts";

function environmentVariant(
  env: Host["environment"],
): "info" | "warning" | "destructive" {
  if (env === "production") return "destructive";
  if (env === "staging") return "warning";
  return "info";
}

function formatBytes(mb: number | null | undefined): string {
  if (mb == null) return "—";
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb} MB`;
}

function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diff = Date.now() - ts;
  if (diff < 0) return new Date(iso).toLocaleString();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleString();
}

export function HostDetailPage() {
  const { hostId } = useParams<{ hostId: string }>();
  const navigate = useNavigate();
  const [host, setHost] = useState<Host | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = useCallback(async () => {
    if (!hostId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const row = await getHost(hostId);
      setHost(row);
    } catch (err) {
      if (err instanceof HostApiError) {
        setLoadError(err.detail);
      } else if (err instanceof ApiError) {
        setLoadError(err.message);
      } else if (err instanceof Error) {
        setLoadError(err.message);
      } else {
        setLoadError("Failed to load host.");
      }
    } finally {
      setLoading(false);
    }
  }, [hostId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runConnectionTest = async () => {
    if (!host) return;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testConnection(host.id);
      setTestResult(result);
    } catch (err) {
      const msg =
        err instanceof HostApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Connection test failed.";
      setTestResult({
        ok: false,
        reached: false,
        authenticated: false,
        host_key_fingerprint: null,
        host_key_algorithm: null,
        latency_ms: null,
        message: msg,
        tested_at: new Date().toISOString(),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    if (!host) return;
    setDeleting(true);
    try {
      await deleteHost(host.id);
      navigate("/hosts", { replace: true });
    } catch (err) {
      const msg =
        err instanceof HostApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Failed to disable host.";
      setLoadError(msg);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  if (loading) {
    return (
      <div className="grid place-items-center py-20 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading host…
      </div>
    );
  }

  if (loadError && !host) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => navigate("/hosts")}
        >
          <ArrowLeft className="h-4 w-4" /> Back to hosts
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Could not load host</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!host) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => navigate("/hosts")}
        >
          <ArrowLeft className="h-4 w-4" /> Back to hosts
        </Button>
        <Alert>
          <AlertTitle>Host not found</AlertTitle>
          <AlertDescription>
            The host you requested no longer exists. It may have been
            disabled.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const environment = host.environment;
  const isProduction = environment === "production";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/hosts")}
          >
            <ArrowLeft className="h-4 w-4" /> Hosts
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight">
                {host.name}
              </h2>
              <Badge variant={environmentVariant(environment)}>
                {environmentLabel(environment)}
              </Badge>
              {host.disabled_at ? (
                <Badge variant="destructive">disabled</Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              {host.username}@{host.hostname_or_ip}:{host.ssh_port}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/hosts/${host.id}/edit`)}
            disabled={!!host.disabled_at}
          >
            <Edit3 className="h-4 w-4" /> Edit
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            disabled={!!host.disabled_at || deleting}
          >
            <Trash2 className="h-4 w-4" /> Disable
          </Button>
        </div>
      </div>

      {loadError ? (
        <Alert variant="destructive">
          <AlertTitle>Action failed</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="h-4 w-4" /> Connection
            </CardTitle>
            <CardDescription>
              SSH target, authentication and host identity.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.hostname_or_ip} value={`${host.hostname_or_ip}:${host.ssh_port}`} mono />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.username} value={host.username} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.auth_method} value={authMethodLabel(host.auth_method)} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.sudo_mode} value={sudoModeLabel(host.sudo_mode)} />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.credential_id}
              value={host.credential_id ?? "—"}
              mono
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.host_key_algorithm}
              value={host.host_key_algorithm ?? "—"}
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.host_key_fingerprint}
              value={host.host_key_fingerprint ?? "not verified yet"}
              mono
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.last_seen_at}
              value={formatRelative(host.last_seen_at)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4" /> Detected OS
            </CardTitle>
            <CardDescription>
              {host.last_seen_at
                ? `Last refreshed ${formatRelative(host.last_seen_at)}`
                : "No detection run yet."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.os_name} value={host.os_name ?? "—"} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.os_version} value={host.os_version ?? "—"} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.arch} value={host.arch ?? "—"} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.package_manager} value={host.package_manager ?? "—"} />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.cpu_cores}
              value={host.cpu_cores != null ? `${host.cpu_cores} cores` : "—"}
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.ram_mb}
              value={formatBytes(host.ram_mb)}
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.disk_total_mb}
              value={formatBytes(host.disk_total_mb)}
            />
            <DetailRow
              label={HOST_DETAIL_FIELD_LABELS.risk_level}
              value={host.risk_level ?? "—"}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Zap className="h-4 w-4" /> Connection test
          </CardTitle>
          <CardDescription>
            Probe the host over SSH to verify reachability, host key, and
            authentication. Secrets are not displayed in the result.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={runConnectionTest} disabled={testing || !!host.disabled_at}>
              {testing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Power className="h-4 w-4" />
              )}
              {testing ? "Testing…" : "Run connection test"}
            </Button>
            {host.disabled_at ? (
              <span className="text-xs text-muted-foreground">
                Disabled hosts cannot be tested.
              </span>
            ) : null}
          </div>

          {testResult ? (
            <Alert variant={testResult.ok ? "success" : "destructive"}>
              <AlertTitle className="flex items-center gap-2">
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {testResult.ok ? "Connection succeeded" : "Connection failed"}
              </AlertTitle>
              <AlertDescription>
                <p>{testResult.message}</p>
                <ul className="mt-2 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                  <li>Reached: {testResult.reached ? "yes" : "no"}</li>
                  <li>
                    Authenticated: {testResult.authenticated ? "yes" : "no"}
                  </li>
                  <li>
                    Latency:{" "}
                    {testResult.latency_ms != null
                      ? `${testResult.latency_ms} ms`
                      : "—"}
                  </li>
                  <li>
                    Host key:{" "}
                    {testResult.host_key_fingerprint ??
                      host.host_key_fingerprint ??
                      "—"}
                  </li>
                </ul>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Tested at {new Date(testResult.tested_at).toLocaleString()}
                </p>
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Metadata</CardTitle>
          <CardDescription>
            Tags, provider, and free-form notes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Tags:</span>
            {host.tags.length > 0 ? (
              host.tags.map((tag) => (
                <Badge key={tag} variant="outline" className="font-mono text-[11px]">
                  {tag}
                </Badge>
              ))
            ) : (
              <span>—</span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.provider} value={host.provider ?? "—"} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.region} value={host.region ?? "—"} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.created_at} value={formatRelative(host.created_at)} />
            <DetailRow label={HOST_DETAIL_FIELD_LABELS.updated_at} value={formatRelative(host.updated_at)} />
          </div>
          <Separator className="my-1 bg-border" />
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Notes
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm">
              {host.notes?.trim() ? host.notes : (
                <span className="text-muted-foreground">No notes recorded.</span>
              )}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" /> Credential reference
          </CardTitle>
          <CardDescription>
            VMAN only stores a reference to the credential entry; the
            underlying secret is sealed in the encrypted vault.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <code className="block break-all rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
            {host.credential_id ?? "no credential attached"}
          </code>
          {isProduction ? (
            <p className="mt-2 text-xs text-amber-400">
              Production host: jobs that touch this machine require extra
              approval.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <XCircle className="h-5 w-5 text-destructive" />
                Disable {host.name}?
              </CardTitle>
              <CardDescription>
                Soft-delete keeps the audit trail and historical jobs but
                stops new commands from running against this host.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setConfirmDelete(false)}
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

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className={mono ? "font-mono text-sm" : "text-sm"}>{value}</p>
    </div>
  );
}
