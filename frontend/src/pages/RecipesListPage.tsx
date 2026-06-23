import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Filter,
  Loader2,
  RefreshCcw,
  Search,
  Wrench,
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
import {
  describeVars,
  recipeRequiresApproval,
  recipeRiskTone,
  type RecipeSummary,
} from "@/lib/recipes";
import { listRecipes, RecipeApiError } from "@/lib/recipesApi";
import { ApiError } from "@/lib/api";

const RISK_FILTERS: { value: "" | "low" | "medium" | "high" | "critical"; label: string }[] = [
  { value: "", label: "All risk levels" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
  { value: "critical", label: "critical" },
];

export function RecipesListPage() {
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState<"" | "low" | "medium" | "high" | "critical">("");
  const [showApprovalOnly, setShowApprovalOnly] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listRecipes();
      setRecipes(rows);
    } catch (err) {
      if (err instanceof RecipeApiError) {
        setError(err.detail);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to load recipes.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (riskFilter && r.risk_level !== riskFilter) return false;
      if (showApprovalOnly && !recipeRequiresApproval(r.policy)) return false;
      if (!q) return true;
      if (r.name.toLowerCase().includes(q)) return true;
      if (r.description.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [recipes, search, riskFilter, showApprovalOnly]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {
      total: recipes.length,
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    let approval = 0;
    for (const r of recipes) {
      c[r.risk_level] = (c[r.risk_level] ?? 0) + 1;
      if (recipeRequiresApproval(r.policy)) approval += 1;
    }
    c.approval = approval;
    return c;
  }, [recipes]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Recipes</h2>
          <p className="text-sm text-muted-foreground">
            The recipe catalogue VMAN ships with. Each recipe defines a
            multi-step procedure that runs on a target host through
            the policy engine and audit log.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCcw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <BookOpen className="h-3.5 w-3.5" />
        <span>Total: {counts.total}</span>
        <span>•</span>
        <span>low: {counts.low}</span>
        <span>•</span>
        <span>medium: {counts.medium}</span>
        <span>•</span>
        <span>high: {counts.high}</span>
        <span>•</span>
        <span>critical: {counts.critical}</span>
        <span>•</span>
        <span>require approval: {counts.approval}</span>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load recipes</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Built-in catalogue</CardTitle>
            <CardDescription>
              Click a recipe to inspect its variables and run it
              against a host.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search name or description…"
                className="h-9 w-64 pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </div>
            <Select
              className="h-9 w-44"
              value={riskFilter}
              onChange={(e) =>
                setRiskFilter(
                  (e.target.value || "") as
                    | ""
                    | "low"
                    | "medium"
                    | "high"
                    | "critical",
                )
              }
              options={RISK_FILTERS}
            />
            <Button
              variant={showApprovalOnly ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowApprovalOnly((v) => !v)}
              title="Show only recipes that require approval"
            >
              <Filter className="h-4 w-4" />
              {showApprovalOnly ? "Approval only" : "All"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading recipes…
            </p>
          ) : filtered.length === 0 ? (
            <EmptyRecipes
              hasAny={recipes.length > 0}
              hasFilter={Boolean(search || riskFilter || showApprovalOnly)}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Steps</TableHead>
                  <TableHead>Vars</TableHead>
                  <TableHead>Phases</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((recipe) => (
                  <TableRow key={recipe.name}>
                    <TableCell>
                      <Link
                        to={`/recipes/${encodeURIComponent(recipe.name)}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {recipe.name}
                      </Link>
                      {recipe.description ? (
                        <p className="mt-0.5 line-clamp-2 max-w-md text-xs text-muted-foreground">
                          {recipe.description.split("\n")[0]}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {recipe.version}
                    </TableCell>
                    <TableCell>
                      <Badge variant={recipeRiskTone(recipe.risk_level)}>
                        {recipe.risk_level}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {recipe.step_count}
                    </TableCell>
                    <TableCell className="font-mono text-[10px] text-muted-foreground">
                      {describeVars(recipe.vars)}
                    </TableCell>
                    <TableCell>
                      <PhaseBadges recipe={recipe} />
                    </TableCell>
                    <TableCell>
                      {recipeRequiresApproval(recipe.policy) ? (
                        <Badge variant="destructive">required</Badge>
                      ) : (
                        <Badge variant="outline">not required</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        to={`/recipes/${encodeURIComponent(recipe.name)}`}
                        className="inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                      >
                        Open <ArrowRight className="h-3 w-3" />
                      </Link>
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

function PhaseBadges({ recipe }: { recipe: RecipeSummary }) {
  const phases: { label: string; present: boolean }[] = [
    { label: "pre", present: recipe.has_preflight },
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

function EmptyRecipes({
  hasAny,
  hasFilter,
}: {
  hasAny: boolean;
  hasFilter: boolean;
}) {
  if (!hasAny) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
        <Wrench className="h-6 w-6" />
        <p>No recipes available.</p>
        <p className="text-xs">
          The built-in catalogue is empty. Drop a YAML file into the
          recipes directory on the server to register a new recipe.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1 py-10 text-center text-sm text-muted-foreground">
      {hasFilter ? (
        <>
          <CheckCircle2 className="h-5 w-5" />
          <p>No recipes match your filter.</p>
        </>
      ) : (
        <>
          <CheckCircle2 className="h-5 w-5" />
          <p>No recipes in this view.</p>
        </>
      )}
    </div>
  );
}
