import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  HardDrive,
  KeyRound,
  Server,
  ShieldCheck,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ApiClientCtor, ApiError } from "@/lib/api";

interface HealthStatus {
  status: string;
}

const api = new ApiClientCtor({ baseUrl: "/api/v1" });

async function fetchHealth(): Promise<HealthStatus | null> {
  try {
    return await api.get<HealthStatus>("/health");
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      // Some deployments mount health at /healthz
      try {
        return await api.get<HealthStatus>("/healthz");
      } catch {
        return null;
      }
    }
    return null;
  }
}

function StatCard({
  title,
  value,
  hint,
  icon: Icon,
}: {
  title: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{value}</div>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export function OverviewPage() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchHealth().then((res) => {
      if (!cancelled) {
        setHealth(res);
        setChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Welcome to VMAN</h2>
          <p className="text-sm text-muted-foreground">
            A secure, agentless control plane for your VPS fleet.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {checked ? (
            health ? (
              <Badge variant="success">API: {health.status}</Badge>
            ) : (
              <Badge variant="outline">API: unreachable</Badge>
            )
          ) : (
            <Badge variant="outline">checking…</Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Hosts"
          value="0"
          hint="Add your first VPS to start managing it."
          icon={Server}
        />
        <StatCard
          title="Active Jobs"
          value="0"
          hint="Recipes and ad-hoc jobs will appear here."
          icon={Activity}
        />
        <StatCard
          title="Encrypted Secrets"
          value="AES-256-GCM"
          hint="All credentials sealed at rest."
          icon={KeyRound}
        />
        <StatCard
          title="Audit Events"
          value="0"
          hint="Every action is recorded."
          icon={ShieldCheck}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Get started</CardTitle>
            <CardDescription>
              Three quick steps before you can run recipes on a target host.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Step
              n={1}
              title="Create your admin account"
              body="First run will require you to bootstrap an admin. The setup page will create the master encryption key."
            />
            <Step
              n={2}
              title="Add a target VPS"
              body="Provide IP, SSH port, username, and either password or private key. Verify the host fingerprint before saving."
            />
            <Step
              n={3}
              title="Run a healthcheck recipe"
              body="The built-in healthcheck reports OS, RAM, disk, and CPU without installing anything on the target."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick links</CardTitle>
            <CardDescription>Jump straight to a section.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <QuickLink to="/hosts" icon={Server} label="Manage hosts" />
            <QuickLink
              to="/recipes"
              icon={HardDrive}
              label="Browse recipes"
            />
            <QuickLink to="/jobs" icon={Activity} label="Recent jobs" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  body,
}: {
  n: number;
  title: string;
  body: string;
}) {
  return (
    <div className="flex gap-4 rounded-md border border-border bg-card p-4">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
        {n}
      </div>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function QuickLink({
  to,
  icon: Icon,
  label,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-md border border-input px-4 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <span className="flex items-center gap-2">
        <Icon className="h-4 w-4" /> {label}
      </span>
      <ArrowRight className="h-4 w-4" />
    </Link>
  );
}
