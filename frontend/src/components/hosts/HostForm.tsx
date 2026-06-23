import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AUTH_METHODS,
  SUDO_MODES,
  ENVIRONMENTS,
  type AuthMethod,
  type Environment,
  type Host,
  type HostCreatePayload,
  type SudoMode,
} from "@/lib/hosts";

export interface HostFormValues {
  name: string;
  hostname_or_ip: string;
  ssh_port: number;
  username: string;
  auth_method: AuthMethod;
  credential_id: string;
  sudo_mode: SudoMode;
  environment: Environment;
  provider: string;
  region: string;
  tags: string;
  notes: string;
}

export interface HostFormProps {
  initial?: Host | null;
  submitLabel: string;
  busy?: boolean;
  errorMessage?: string | null;
  onSubmit: (payload: HostCreatePayload) => void;
  onCancel?: () => void;
}

const DEFAULTS: HostFormValues = {
  name: "",
  hostname_or_ip: "",
  ssh_port: 22,
  username: "root",
  auth_method: "key",
  credential_id: "",
  sudo_mode: "root",
  environment: "experiment",
  provider: "",
  region: "",
  tags: "",
  notes: "",
};

function fromHost(host: Host | null | undefined): HostFormValues {
  if (!host) return { ...DEFAULTS };
  return {
    name: host.name,
    hostname_or_ip: host.hostname_or_ip,
    ssh_port: host.ssh_port,
    username: host.username,
    auth_method: host.auth_method,
    credential_id: host.credential_id ?? "",
    sudo_mode: host.sudo_mode,
    environment: host.environment,
    provider: host.provider ?? "",
    region: host.region ?? "",
    tags: host.tags.join(", "),
    notes: host.notes ?? "",
  };
}

function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function validate(values: HostFormValues): string | null {
  if (!values.name.trim()) return "Name is required.";
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(values.name.trim())) {
    return "Name must start with a letter or digit, then [a-zA-Z0-9_.-], max 64 chars.";
  }
  if (!values.hostname_or_ip.trim()) return "Hostname or IP is required.";
  if (
    values.ssh_port < 1 ||
    values.ssh_port > 65535 ||
    !Number.isInteger(values.ssh_port)
  ) {
    return "SSH port must be an integer between 1 and 65535.";
  }
  if (!values.username.trim()) return "SSH username is required.";
  if (!values.credential_id.trim()) {
    return "A credential reference is required. Add one in the vault first, then paste its id here.";
  }
  return null;
}

export function HostForm({
  initial,
  submitLabel,
  busy = false,
  errorMessage,
  onSubmit,
  onCancel,
}: HostFormProps) {
  const [values, setValues] = useState<HostFormValues>(() => fromHost(initial));

  useEffect(() => {
    setValues(fromHost(initial));
  }, [initial]);

  const update = <K extends keyof HostFormValues>(
    key: K,
    value: HostFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const err = validate(values);
    if (err) return;
    const payload: HostCreatePayload = {
      name: values.name.trim(),
      hostname_or_ip: values.hostname_or_ip.trim(),
      ssh_port: values.ssh_port,
      username: values.username.trim(),
      auth_method: values.auth_method,
      credential_id: values.credential_id.trim(),
      sudo_mode: values.sudo_mode,
      environment: values.environment,
      provider: values.provider.trim() || null,
      region: values.region.trim() || null,
      tags: parseTags(values.tags),
      notes: values.notes,
    };
    onSubmit(payload);
  };

  const validationError = validate(values);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {errorMessage ? (
        <Alert variant="destructive">
          <AlertTitle>Could not save host</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="host-name">Name</Label>
          <Input
            id="host-name"
            value={values.name}
            onChange={(e) => update("name", e.target.value)}
            placeholder="sg-1gb-01"
            autoComplete="off"
            required
          />
          <p className="text-xs text-muted-foreground">
            Short label used in jobs and URLs. Letters, digits, dot, dash,
            underscore.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-env">Environment</Label>
          <Select
            id="host-env"
            value={values.environment}
            onChange={(e) => update("environment", e.target.value as Environment)}
            options={ENVIRONMENTS.map((e) => ({ value: e.value, label: e.label }))}
          />
          <p className="text-xs text-muted-foreground">
            Production hosts require extra confirmation on risky jobs.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-host">Hostname or IP</Label>
          <Input
            id="host-host"
            value={values.hostname_or_ip}
            onChange={(e) => update("hostname_or_ip", e.target.value)}
            placeholder="10.0.0.1 or vps.example.com"
            autoComplete="off"
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-port">SSH port</Label>
          <Input
            id="host-port"
            type="number"
            min={1}
            max={65535}
            value={values.ssh_port}
            onChange={(e) => update("ssh_port", Number(e.target.value) || 0)}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-user">SSH username</Label>
          <Input
            id="host-user"
            value={values.username}
            onChange={(e) => update("username", e.target.value)}
            placeholder="root or ubuntu"
            autoComplete="off"
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-auth">Auth method</Label>
          <Select
            id="host-auth"
            value={values.auth_method}
            onChange={(e) => update("auth_method", e.target.value as AuthMethod)}
            options={AUTH_METHODS.map((m) => ({ value: m.value, label: m.label }))}
          />
          <p className="text-xs text-muted-foreground">
            {AUTH_METHODS.find((m) => m.value === values.auth_method)?.hint}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-credential">Credential reference</Label>
          <Input
            id="host-credential"
            value={values.credential_id}
            onChange={(e) => update("credential_id", e.target.value)}
            placeholder="vault-credential-id"
            autoComplete="off"
            required
          />
          <p className="text-xs text-muted-foreground">
            The id of an entry already stored in the encrypted vault. The
            secret itself is never displayed or transmitted through this
            form.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-sudo">Sudo mode</Label>
          <Select
            id="host-sudo"
            value={values.sudo_mode}
            onChange={(e) => update("sudo_mode", e.target.value as SudoMode)}
            options={SUDO_MODES.map((m) => ({ value: m.value, label: m.label }))}
          />
          <p className="text-xs text-muted-foreground">
            {SUDO_MODES.find((m) => m.value === values.sudo_mode)?.hint}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-provider">Provider (optional)</Label>
          <Input
            id="host-provider"
            value={values.provider}
            onChange={(e) => update("provider", e.target.value)}
            placeholder="Contabo, Vultr, DO, …"
            autoComplete="off"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="host-region">Region (optional)</Label>
          <Input
            id="host-region"
            value={values.region}
            onChange={(e) => update("region", e.target.value)}
            placeholder="sg-1, fra-1, nyc-3, …"
            autoComplete="off"
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="host-tags">Tags</Label>
          <Input
            id="host-tags"
            value={values.tags}
            onChange={(e) => update("tags", e.target.value)}
            placeholder="singapore, 1gb, experiment"
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">
            Comma separated. Used for filtering and bulk actions.
          </p>
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="host-notes">Notes</Label>
          <Textarea
            id="host-notes"
            value={values.notes}
            onChange={(e) => update("notes", e.target.value)}
            placeholder="Anything the next operator should know about this box."
            rows={4}
          />
          <p className="text-xs text-muted-foreground">
            Free-form. Anything that looks like a secret is redacted in
            the audit log.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy || validationError !== null}>
          {busy ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
