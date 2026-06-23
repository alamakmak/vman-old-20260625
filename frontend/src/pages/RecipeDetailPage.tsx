import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clipboard,
  Clock,
  Code2,
  Cpu,
  Globe2,
  Loader2,
  RefreshCcw,
  ShieldAlert,
  Wrench,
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
import { Textarea } from "@/components/ui/textarea";
import {
  describeVars,
  recipeRequiresApproval,
  recipeRiskTone,
  type RecipeDetail,
} from "@/lib/recipes";
import { ApiError } from "@/lib/api";
import { getRecipe, RecipeApiError } from "@/lib/recipesApi";
import { listHosts, HostApiError } from "@/lib/hostsApi";
import { type Host } from "@/lib/hosts";
import { RecipeRunForm } from "@/components/recipes/RecipeRunForm";

export function RecipeDetailPage() {
  const { name = "" } = useParams<{ name: string }>();
  const navigate = useNavigate();
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [yamlCopied, setYamlCopied] = useState(false);

  const refresh = async () => {
    if (!name) return;
    setLoading(true);
    setError(null);
    try {
      const [row, hostList] = await Promise.all([
        getRecipe(name),
        listHosts({ includeDisabled: false }),
      ]);
      setRecipe(row);
      setHosts(hostList);
    } catch (err) {
      if (err instanceof RecipeApiError) {
        setError(err.detail);
      } else if (err instanceof HostApiError) {
        setError(err.detail);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to load recipe.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // We only want to refetch when the recipe name changes; the
    // hosts list is a secondary concern.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const copyYaml = async () => {
    if (!recipe) return;
    try {
      await navigator.clipboard.writeText(recipe.yaml);
      setYamlCopied(true);
      window.setTimeout(() => setYamlCopied(false), 1500);
    } catch {
      // Clipboard access is best-effort; ignore the failure.
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/recipes")}
          >
            <ArrowLeft className="h-4 w-4" /> Back to catalogue
          </Button>
        </div>
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading recipe…
        </p>
      </div>
    );
  }

  if (error || !recipe) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/recipes")}>
            <ArrowLeft className="h-4 w-4" /> Back to catalogue
          </Button>
        </div>
        <Alert variant="destructive">
          <AlertTitle>Could not load recipe</AlertTitle>
          <AlertDescription>{error ?? "Recipe not found."}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/recipes")}>
            <ArrowLeft className="h-4 w-4" /> Catalogue
          </Button>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              {recipe.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              v{recipe.version} • {recipe.step_count} step
              {recipe.step_count === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={recipeRiskTone(recipe.risk_level)}>
            {recipe.risk_level} risk
          </Badge>
          {recipeRequiresApproval(recipe.policy) ? (
            <Badge variant="destructive">requires approval</Badge>
          ) : (
            <Badge variant="outline">no approval</Badge>
          )}
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCcw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {recipe.description ? (
        <p className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
          {recipe.description}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-4 w-4" /> Overview
              </CardTitle>
              <CardDescription>
                Static metadata and the policy attached to this recipe.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <div className="grid grid-cols-[10rem_1fr] items-center gap-x-3 gap-y-2">
                <span className="text-muted-foreground">Risk level</span>
                <span>
                  <Badge variant={recipeRiskTone(recipe.risk_level)}>
                    {recipe.risk_level}
                  </Badge>
                </span>

                <span className="text-muted-foreground">Steps</span>
                <span>{recipe.step_count}</span>

                <span className="text-muted-foreground">Phases</span>
                <PhaseSummary recipe={recipe} />

                <span className="text-muted-foreground">Variables</span>
                <span className="font-mono text-xs">
                  {describeVars(recipe.vars)}
                </span>

                <span className="text-muted-foreground">Source</span>
                <span>{recipe.source}</span>

                <span className="text-muted-foreground">
                  <Globe2 className="mr-1 inline h-3.5 w-3.5" /> Supported OS
                </span>
                <span className="font-mono text-xs">
                  {describeSupportedOs(recipe.supported_os)}
                </span>

                <span className="text-muted-foreground">
                  <ShieldAlert className="mr-1 inline h-3.5 w-3.5" /> Policy
                </span>
                <span className="text-xs">
                  requires approval:{" "}
                  <strong>
                    {recipeRequiresApproval(recipe.policy) ? "yes" : "no"}
                  </strong>
                  {(recipe.policy.forbidden_on_environments ?? []).length >
                  0
                    ? ` • forbidden on: ${(recipe.policy.forbidden_on_environments ?? []).join(", ")}`
                    : ""}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" /> Variables
              </CardTitle>
              <CardDescription>
                The form below is generated from this schema. Edit a
                recipe to change the inputs the user sees.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {Object.keys(recipe.vars).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  This recipe does not declare any variables.
                </p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {Object.entries(recipe.vars).map(([name, spec]) => (
                    <li
                      key={name}
                      className="flex flex-col gap-0.5 rounded-md border border-border p-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs">{name}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {spec.type}
                        </Badge>
                        {spec.required ? (
                          <Badge variant="destructive" className="text-[10px]">
                            required
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            optional
                          </Badge>
                        )}
                      </div>
                      {spec.description ? (
                        <p className="text-xs text-muted-foreground">
                          {spec.description}
                        </p>
                      ) : null}
                      {spec.default !== null && spec.default !== undefined ? (
                        <p className="text-[11px] text-muted-foreground">
                          default: <code>{String(spec.default)}</code>
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <RecipeRunForm
            recipe={recipe}
            hosts={hosts}
            defaultHostId={hosts[0]?.id}
          />

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Code2 className="h-4 w-4" /> Recipe body
                </CardTitle>
                <CardDescription>
                  The raw YAML forwarded to <code>/api/recipes/run</code>.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={copyYaml}
                title="Copy the YAML body to the clipboard"
              >
                {yamlCopied ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" /> Copied
                  </>
                ) : (
                  <>
                    <Clipboard className="h-4 w-4" /> Copy
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent>
              <Textarea
                readOnly
                value={recipe.yaml}
                className="min-h-[280px] font-mono text-xs"
              />
              <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" /> Read-only — the dashboard
                does not edit recipe bodies. Drop a new YAML into the
                server's recipe directory to change a recipe.
              </p>
            </CardContent>
          </Card>

          {recipeRequiresApproval(recipe.policy) ? (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>This recipe is gated by policy</AlertTitle>
              <AlertDescription>
                Every run enters the approval queue and waits for a
                second user to sign off before it can execute. The
                recipe run form on this page will ask you to
                acknowledge that before it lets you submit.
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Wrench className="h-3.5 w-3.5" /> Looking for something else?
        </span>
        <Link to="/recipes" className="text-primary hover:underline">
          Back to recipe catalogue
        </Link>
      </div>
    </div>
  );
}

function PhaseSummary({ recipe }: { recipe: RecipeDetail }) {
  const phases: { label: string; present: boolean }[] = [
    { label: "preflight", present: recipe.has_preflight },
    { label: "steps", present: recipe.step_count > 0 },
    { label: "verify", present: recipe.has_verify },
    { label: "rollback", present: recipe.has_rollback },
  ];
  return (
    <div className="flex flex-wrap gap-1">
      {phases.map((p) => (
        <Badge
          key={p.label}
          variant={p.present ? "outline" : "outline"}
          className={
            p.present
              ? "font-mono text-[10px]"
              : "font-mono text-[10px] opacity-40 line-through"
          }
        >
          {p.label}
        </Badge>
      ))}
    </div>
  );
}

function describeSupportedOs(spec: RecipeDetail["supported_os"]): string {
  const families = spec.families ?? [];
  const names = spec.names ?? [];
  if (families.length === 0 && names.length === 0) {
    return "any";
  }
  return [...families, ...names].join(", ");
}
