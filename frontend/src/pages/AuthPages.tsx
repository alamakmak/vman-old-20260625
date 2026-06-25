import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { HardDrive, LogIn, ShieldCheck } from "lucide-react";
import { ApiError } from "@/lib/api";
import { login } from "@/lib/authApi";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login({ username, password });
      navigate("/");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Unable to sign in.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <HardDrive className="h-6 w-6" />
          </div>
          <CardTitle>Sign in to VMAN</CardTitle>
          <CardDescription>
            Use your admin credentials. First-time setup is on the next page.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error ? (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </CardContent>
          <CardFooter className="flex flex-col gap-3">
            <Button type="submit" className="w-full" disabled={busy}>
              <LogIn className="h-4 w-4" />
              {busy ? "Signing in…" : "Sign in"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              No account yet?{" "}
              <Link
                to="/setup"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Run first-time setup
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

export function SetupPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <CardTitle>First-time setup</CardTitle>
          <CardDescription>
            The backend will prompt you to create the master encryption key and
            bootstrap the first admin user. This page is a placeholder for the
            full wizard.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            The setup wizard will:
          </p>
          <ul className="ml-5 list-disc space-y-1">
            <li>Generate a 32-byte master key (or load one from env)</li>
            <li>Initialize the SQLite database via Alembic migrations</li>
            <li>Create the first admin user (Argon2id password hash)</li>
            <li>Provision a recovery code set for the admin</li>
          </ul>
        </CardContent>
        <CardFooter className="flex justify-center gap-3">
          <Link to="/login">
            <Button variant="outline" type="button">
              Back to sign in
            </Button>
          </Link>
          <Link to="/">
            <Button type="button">Continue to dashboard</Button>
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
