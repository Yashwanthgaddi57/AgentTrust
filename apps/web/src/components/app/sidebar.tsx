"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bot,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  ShieldHalf,
  Siren,
  Wallet,
  Wrench,
} from "lucide-react";

import { BrandMark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const groups = [
  {
    label: "Operate",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/agents", label: "Agents", icon: Bot },
      { href: "/dashboard/tools", label: "Tools", icon: Wrench },
      { href: "/dashboard/policies", label: "Policies", icon: ShieldHalf },
      { href: "/dashboard/approvals", label: "Approvals", icon: ClipboardCheck, badge: true },
      { href: "/dashboard/playground", label: "Playground", icon: Activity },
    ],
  },
  {
    label: "Governance",
    items: [
      { href: "/dashboard/budgets", label: "Budgets", icon: Wallet },
      { href: "/dashboard/audit", label: "Audit log", icon: ScrollText },
      { href: "/dashboard/testing", label: "Agent testing", icon: FlaskConical },
      { href: "/dashboard/incidents", label: "Incidents", icon: Siren },
    ],
  },
  {
    label: "Workspace",
    items: [{ href: "/dashboard/settings", label: "Settings", icon: Settings }],
  },
];

export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { user, orgId } = useAuth();

  const { data } = useQuery({
    queryKey: ["sidebar", "pending-approvals", orgId],
    queryFn: () =>
      api<{ approvals: unknown[] }>("/api/v1/approvals?status=PENDING&page_size=100", {
        orgScoped: true,
      }),
    enabled: Boolean(orgId),
    refetchInterval: 60_000,
  });
  const pending = data?.approvals.length ?? 0;

  const groupsWithAdmin = user?.is_super_admin
    ? groups.map((group) =>
        group.label === "Workspace"
          ? { ...group, items: [...group.items, { href: "/dashboard/admin", label: "Platform admin", icon: Settings }] }
          : group,
      )
    : groups;

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-r bg-card/60 transition-[width] duration-200",
        collapsed ? "w-[60px]" : "w-[232px]",
      )}
    >
      <div className={cn("flex h-14 items-center border-b px-3", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/dashboard" className="flex items-center gap-2" onClick={onNavigate}>
          <BrandMark />
          {!collapsed ? <span className="text-sm font-semibold tracking-tight">AgentTrust</span> : null}
        </Link>
        {!collapsed ? (
          <button
            onClick={onToggle}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {collapsed ? (
        <div className="flex justify-center border-b py-2">
          <button
            onClick={onToggle}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-4 scrollbar-thin">
        {groupsWithAdmin.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <p className="mb-1.5 px-2 font-mono text-[9.5px] uppercase tracking-widest text-muted-foreground">
                {group.label}
              </p>
            ) : null}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(item.href);
                const link = (
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs transition-colors",
                      active
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                      collapsed && "justify-center px-0 py-2",
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
                    {"badge" in item && item.badge && pending > 0 && !collapsed ? (
                      <Badge variant="warning" className="px-1.5 py-0 font-mono text-[9px]">
                        {pending > 99 ? "99+" : pending}
                      </Badge>
                    ) : null}
                  </Link>
                );
                if (!collapsed) return <div key={item.href}>{link}</div>;
                return (
                  <Tooltip key={item.href}>
                    <TooltipTrigger asChild>{link}</TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed ? (
        <div className="border-t p-3">
          <div className="rounded-lg border bg-background/60 p-2.5">
            <p className="font-mono text-[9.5px] uppercase tracking-widest text-muted-foreground">Enforcement</p>
            <p className="mt-1 flex items-center gap-1.5 text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              default-deny active
            </p>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
