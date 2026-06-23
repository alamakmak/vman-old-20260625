import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Loader2,
  Play,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  defaultVarValue,
  describeVars,
  emptyRecipeRunForm,
  recipeRequiresApproval,
  type RecipeDetail,
  type RecipeRunFormValues,
  type RecipeVarSpec,
} from "@/lib/recipes";
import { type Host } from "@/lib/hosts";
import { ApiError } from "@/lib/api";
import { buildRunPayload, RecipeApiError, runRecipe } from "@/lib/recipesApi";

export interface RecipeRunFormProps {
  recipe: RecipeDetail;
  hosts: Host[];
  defaultHostId?: string;
}

/**
 * The run-recipe form.  Reads the recipe's ``vars`` schema and
 * generates one input per variable.  Surfaces policy warnings
 * (forbidden environments, requires_approval) and refuses to
 * submit until the user has acknowledged the approval prompt.
 */
export function RecipeRunForm({
  recipe,
  hosts,
  defaultHostId,
}: RecipeRunFormProps) {
  const navigate = useNavigate();
  const initialHost = defaultHostId ?? hosts[0]?.id ?? "";
  const initialVars = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [name, spec] of Object.entries(recipe.vars)) {
      out[name] = defaultVarValue(spec);
    }
    return out;
  }, [recipe.vars]);

  const [form, setForm] = useState<RecipeRunFormValues>(() => ({
    ...emptyRecipeRunForm(initialHost),
    vars: initialVars,
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep form.vars in sync if the recipe changes (e.g. user picks
  // a different recipe on the same page).
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      vars: { ...prev.vars, ...initialVars },
    }));
  }, [initialVars]);

  const host = hosts.find((h) => h.id === form.host_id);
  const requiresApproval = recipeRequiresApproval(recipe.policy);
  const forbiddenEnvs = recipe.policy.forbidden_on_environments ?? [];
  const forbiddenForHost =
    host && forbiddenEnvs.length > 0
      ? forbiddenEnvs.includes(host.environment)
      : false;

  const missingRequired = useMemo(() => {
    const missing: string[] = [];
    for (const [name, spec] of Object.entries(recipe.vars)) {
      if (!spec.required) continue;
      const raw = form.vars[name] ?? "";
      if (raw.trim() === "") missing.push(name);
    }
    return missing;
  }, [recipe.vars, form.vars]);

  const hostOptions = hosts.map((h) => ({
    value: h.id,
    label: h.disabled_at
      ? `${h.name} — ${h.hostname_or_ip} (disabled)`
      : `${h.name} — ${h.hostname_or_ip}`,
    disabled: Boolean(h.disabled_at),
  }));

  const canSubmit =
    !submitting &&
    hosts.length > 0 &&
    form.host_id !== "" &&
    missingRequired.length === 0 &&
    (!requiresApproval || form.acknowledged_approval) &&
    !forbiddenForHost;

  const updateVar = (name: string, value: string) => {
    setForm((prev) => ({
      ...prev,
      vars: { ...prev.vars, [name]: value },
    }));
  };

  const updateField = <K extends keyof RecipeRunFormValues>(
    name: K,
    value: RecipeRunFormValues[K],
  ) => {
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = buildRunPayload(form, recipe);
      const result = await runRecipe(payload);
      // The jobs dashboard has a live SSE log stream; jump there
      // immediately so the user can watch the run.
      navigate(`/jobs/${result.job_id}`);
    } catch (err) {
      if (err instanceof RecipeApiError) {
        setError(err.detail);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to start recipe run.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Wrench className="h-4 w-4" /> Run {recipe.name}
        </CardTitle>
        <CardDescription>
          Submit this recipe against one of your hosts.  All command
          output is routed through the policy engine, redacted, and
          stored in the audit log.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Could not start the recipe</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {hosts.length === 0 ? (
            <Alert>
              <AlertTitle>No hosts available</AlertTitle>
              <AlertDescription>
                Add at least one host before you can run a recipe. The
                inventory lives under the <strong>Hosts</strong> tab.
              </AlertDescription>
            </Alert>
          ) : null}

          {forbiddenForHost && host ? (
            <Alert variant="destructive">
              <AlertTitle>This recipe is forbidden on {host.environment}</AlertTitle>
              <AlertDescription>
                The recipe policy blocks running on
                {" "}
                {forbiddenEnvs.join(", ")} environments. Pick a
                different host to continue.
              </AlertDescription>
            </Alert>
          ) : null}

          <PolicyWarning
            recipe={recipe}
            hostEnvironment={host?.environment ?? null}
            requiresApproval={requiresApproval}
            forbiddenEnvs={forbiddenEnvs}
          />

          <div className="grid gap-2 sm:max-w-md">
            <Label htmlFor="recipe-host">Host</Label>
            <Select
              id="recipe-host"
              className="h-9"
              value={form.host_id}
              onChange={(e) => updateField("host_id", e.target.value)}
              options={hostOptions}
              placeholder={hostOptions.length === 0 ? "No hosts available" : undefined}
            />
            {host ? (
              <p className="text-xs text-muted-foreground">
                environment: {host.environment}
              </p>
            ) : null}
          </div>

          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="recipe-timeout">Timeout (seconds)</Label>
            <Input
              id="recipe-timeout"
              type="number"
              min={1}
              max={86400}
              value={String(form.timeout_seconds)}
              onChange={(e) => {
                const next = Number(e.target.value);
                updateField(
                  "timeout_seconds",
                  Number.isFinite(next) && next > 0 ? Math.trunc(next) : 1,
                );
              }}
            />
          </div>

          {Object.keys(recipe.vars).length > 0 ? (
            <div className="grid gap-3 rounded-md border border-dashed border-border p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Recipe variables</p>
                <span className="text-xs text-muted-foreground">
                  {describeVars(recipe.vars)}
                </span>
              </div>
              {Object.entries(recipe.vars).map(([name, spec]) => (
                <VarInput
                  key={name}
                  name={name}
                  spec={spec}
                  value={form.vars[name] ?? ""}
                  onChange={(value) => updateVar(name, value)}
                />
              ))}
            </div>
          ) : null}

          {missingRequired.length > 0 ? (
            <Alert variant="destructive">
              <AlertTitle>Missing required variables</AlertTitle>
              <AlertDescription>
                Please fill in: {missingRequired.join(", ")}.
              </AlertDescription>
            </Alert>
          ) : null}

          {requiresApproval ? (
            <label className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-2 focus:ring-ring"
                checked={form.acknowledged_approval}
                onChange={(e) =>
                  updateField("acknowledged_approval", e.target.checked)
                }
              />
              <span>
                <ShieldAlert className="mr-1 inline h-4 w-4 text-amber-500" />
                This recipe requires approval. The job will sit in the
                queue until another user (or the system) approves it.
                Tick the box to confirm you understand the run will be
                held for review.
              </span>
            </label>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(-1)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {submitting ? "Starting…" : "Run recipe"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

interface VarInputProps {
  name: string;
  spec: RecipeVarSpec;
  value: string;
  onChange: (value: string) => void;
}

function VarInput({ name, spec, value, onChange }: VarInputProps) {
  const labelId = `var-${name}-label`;
  const helpId = `var-${name}-help`;
  const required = spec.required;

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        <Label id={labelId} htmlFor={`var-${name}`}>
          {name}
        </Label>
        <Badge variant="outline" className="font-mono text-[10px]">
          {spec.type}
        </Badge>
        {required ? (
          <Badge variant="destructive" className="text-[10px]">
            required
          </Badge>
        ) : null}
      </div>
      {spec.type === "bool" ? (
        <Select
          id={`var-${name}`}
          className="h-9 sm:max-w-xs"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          options={[
            { value: "true", label: "true" },
            { value: "false", label: "false" },
          ]}
        />
      ) : (
        <Input
          id={`var-${name}`}
          type={spec.type === "int" || spec.type === "number" ? "number" : "text"}
          className="h-9 sm:max-w-md"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={spec.description ? helpId : undefined}
        />
      )}
      {spec.description ? (
        <p
          id={helpId}
          className="text-xs text-muted-foreground"
        >
          {spec.description}
        </p>
      ) : null}
    </div>
  );
}

interface PolicyWarningProps {
  recipe: RecipeDetail;
  hostEnvironment: string | null | undefined;
  requiresApproval: boolean;
  forbiddenEnvs: string[];
}

function PolicyWarning({
  recipe,
  hostEnvironment,
  requiresApproval,
  forbiddenEnvs,
}: PolicyWarningProps) {
  if (!requiresApproval && forbiddenEnvs.length === 0) {
    return null;
  }
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-500" />
      <div>
        <p className="font-medium">Policy warning</p>
        {requiresApproval ? (
          <p className="text-xs text-muted-foreground">
            Recipe <strong>{recipe.name}</strong> requires approval
            before it can run.  The run will sit in the approval
            queue.
          </p>
        ) : null}
        {forbiddenEnvs.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            This recipe is <strong>forbidden on</strong>:{" "}
            {forbiddenEnvs.join(", ")}.
            {hostEnvironment
              ? ` Selected host environment: ${hostEnvironment}.`
              : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}
