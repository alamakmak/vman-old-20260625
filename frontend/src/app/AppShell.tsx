import { NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  Gauge,
  HardDrive,
  LayoutDashboard,
  ScrollText,
  Server,
  Shield,
  Terminal,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const navItems: NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/hosts", label: "Hosts", icon: Server },
  { to: "/jobs", label: "Jobs", icon: Activity },
  { to: "/recipes", label: "Recipes", icon: Wrench },
  { to: "/logs", label: "Logs", icon: ScrollText },
  { to: "/audit", label: "Audit", icon: Shield },
];

const utilityItems: NavItem[] = [
  { to: "/terminal", label: "Terminal", icon: Terminal },
  { to: "/settings", label: "Settings", icon: Gauge },
];

function NavList({
  items,
  className,
}: {
  items: NavItem[];
  className?: string;
}) {
  return (
    <nav className={cn("flex flex-col gap-1", className)}>
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )
          }
        >
          <Icon className="h-4 w-4" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell() {
  return (
    <div className="grid min-h-screen grid-cols-[16rem_1fr] bg-background text-foreground">
      <aside className="flex flex-col border-r border-border bg-card/40">
        <div className="flex h-16 items-center gap-2 border-b border-border px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/15 text-primary">
            <HardDrive className="h-5 w-5" />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">VMAN</span>
            <span className="text-xs text-muted-foreground">
              Secure VPS Fleet
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          <NavList items={navItems} />
          <Separator className="my-4 bg-border" />
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Utilities
          </p>
          <NavList items={utilityItems} />
        </div>

        <div className="border-t border-border p-4 text-xs text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>v0.1.0 — alpha</span>
            <Badge variant="success">local</Badge>
          </div>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border bg-card/40 px-8">
          <div>
            <h1 className="text-lg font-semibold">Dashboard</h1>
            <p className="text-xs text-muted-foreground">
              Manage your SSH fleet, recipes, and jobs from a single place.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">agentless</Badge>
            <Badge variant="outline">encrypted vault</Badge>
          </div>
        </header>
        <div className="flex-1 px-8 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
