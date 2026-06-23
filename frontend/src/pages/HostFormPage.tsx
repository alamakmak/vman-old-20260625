import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { HostForm } from "@/components/hosts/HostForm";
import { ApiError } from "@/lib/api";
import { createHost, getHost, HostApiError, updateHost } from "@/lib/hostsApi";
import type { Host, HostCreatePayload, HostUpdatePayload } from "@/lib/hosts";

interface PageProps {
  mode: "create" | "edit";
}

export function HostFormPage({ mode }: PageProps) {
  const { hostId } = useParams<{ hostId: string }>();
  const navigate = useNavigate();
  const [host, setHost] = useState<Host | null>(null);
  const [loading, setLoading] = useState(mode === "edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "edit") return;
    if (!hostId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getHost(hostId)
      .then((row) => {
        if (!cancelled) setHost(row);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof HostApiError) setError(err.detail);
        else if (err instanceof ApiError) setError(err.message);
        else if (err instanceof Error) setError(err.message);
        else setError("Failed to load host.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, hostId]);

  const handleSubmit = async (payload: HostCreatePayload) => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const created = await createHost(payload);
        navigate(`/hosts/${created.id}`, { replace: true });
        return;
      }
      if (!hostId) return;
      const updatePayload: HostUpdatePayload = payload;
      const updated = await updateHost(hostId, updatePayload);
      setHost(updated);
      navigate(`/hosts/${updated.id}`, { replace: true });
    } catch (err) {
      if (err instanceof HostApiError) setError(err.detail);
      else if (err instanceof ApiError) setError(err.message);
      else if (err instanceof Error) setError(err.message);
      else setError("Failed to save host.");
      setBusy(false);
    }
  };

  const title = mode === "create" ? "Add host" : "Edit host";
  const description =
    mode === "create"
      ? "Register a new target VPS. Secrets are never displayed on this page — only vault references."
      : "Update metadata for this host. Secret material cannot be edited here; rotate it in the vault.";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            navigate(mode === "create" ? "/hosts" : (hostId ? `/hosts/${hostId}` : "/hosts"))
          }
        >
          <ArrowLeft className="h-4 w-4" />
          {mode === "create" ? "Back to hosts" : "Back to host"}
        </Button>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>

      {error && !loading ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load host</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {mode === "create" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New host</CardTitle>
            <CardDescription>
              You will need a credential id from the encrypted vault.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HostForm
              submitLabel="Create host"
              onSubmit={handleSubmit}
              busy={busy}
              errorMessage={null}
              onCancel={() => navigate("/hosts")}
            />
          </CardContent>
        </Card>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Loading host…</p>
      ) : host ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{host.name}</CardTitle>
            <CardDescription>
              <Link to={`/hosts/${host.id}`} className="text-primary hover:underline">
                View detail page
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HostForm
              initial={host}
              submitLabel="Save changes"
              onSubmit={handleSubmit}
              busy={busy}
              errorMessage={null}
              onCancel={() => navigate(`/hosts/${host.id}`)}
            />
          </CardContent>
        </Card>
      ) : (
        <Alert>
          <AlertTitle>Host not found</AlertTitle>
          <AlertDescription>
            The host you are trying to edit no longer exists.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
