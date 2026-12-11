"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BookOpen,
  CheckCheck,
  ChevronDown,
  ChevronsUpDown,
  Command,
  ExternalLink,
  LogOut,
  Menu,
  Search,
  Settings,
  UserRound,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import type { Notification } from "@/lib/types";

const labels: Record<string, string> = {
  dashboard: "Overview",
  agents: "Agents",
  tools: "Tools",
  policies: "Policies",
  approvals: "Approvals",
  audit: "Audit log",
  playground: "Playground",
  budgets: "Budgets",
  testing: "Agent testing",
  incidents: "Incidents",
  settings: "Settings",
  admin: "Platform admin",
};

export function Topbar({
  onOpenCommand,
  onOpenMobileNav,
}: {
  onOpenCommand: () => void;
  onOpenMobileNav: () => void;
}) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { user, organizations, orgId, switchOrg, logout } = useAuth();

  const { data: notificationData } = useQuery({
    queryKey: ["notifications", orgId],
    queryFn: () => api<{ notifications: Notification[]; unread: number }>("/api/v1/notifications?limit=20"),
    enabled: Boolean(orgId),
    refetchInterval: 60_000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) => api(`/api/v1/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAll = useMutation({
    mutationFn: () => api("/api/v1/notifications/read-all", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const currentOrg = organizations.find((org) => org.id === orgId);
  const segments = pathname.split("/").filter(Boolean);
  const unread = notificationData?.unread ?? 0;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background/80 px-3 backdrop-blur sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onOpenMobileNav} aria-label="Open navigation">
          <Menu className="h-4 w-4" />
        </Button>
        <nav className="flex min-w-0 items-center gap-1.5 text-xs">
          {segments.map((segment, index) => {
            const href = "/" + segments.slice(0, index + 1).join("/");
            const last = index === segments.length - 1;
            return (
              <span key={href} className="flex min-w-0 items-center gap-1.5">
                {index > 0 ? <span className="text-muted-foreground/60">/</span> : null}
                {last ? (
                  <span className="truncate font-medium">{labels[segment] ?? segment}</span>
                ) : (
                  <Link href={href} className="truncate text-muted-foreground hover:text-foreground">
                    {labels[segment] ?? segment}
                  </Link>
                )}
              </span>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={onOpenCommand}
          className="hidden h-8 items-center gap-2 rounded-md border bg-card px-2.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground sm:flex"
        >
          <Search className="h-3.5 w-3.5" />
          Search
          <kbd className="ml-3 flex items-center gap-0.5 rounded border bg-muted px-1 py-0.5 font-mono text-[9.5px]">
            <Command className="h-2.5 w-2.5" />K
          </kbd>
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {unread > 0 ? (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <div className="flex items-center justify-between px-2 py-1.5">
              <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
              {unread > 0 ? (
                <button
                  onClick={() => markAll.mutate()}
                  className="flex items-center gap-1 text-[10px] text-primary hover:underline"
                >
                  <CheckCheck className="h-3 w-3" /> Mark all read
                </button>
              ) : null}
            </div>
            <DropdownMenuSeparator />
            <div className="max-h-80 overflow-y-auto scrollbar-thin">
              {(notificationData?.notifications ?? []).length === 0 ? (
                <p className="px-3 py-6 text-center text-[11px] text-muted-foreground">No notifications yet.</p>
              ) : (
                notificationData?.notifications.map((notification) => (
                  <button
                    key={notification.id}
                    onClick={() => !notification.read && markRead.mutate(notification.id)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 border-b px-3 py-2.5 text-left last:border-0 hover:bg-accent",
                      !notification.read && "bg-primary/[0.04]",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium">{notification.title}</span>
                      <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
                        {notification.severity}
                      </span>
                    </span>
                    <span className="text-[10.5px] leading-4 text-muted-foreground">{notification.message}</span>
                  </button>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-accent" aria-label="Workspace menu">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15 font-mono text-[10px] font-semibold text-primary">
                {(currentOrg?.name ?? "W").slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-[120px] truncate text-[11px] font-medium sm:block">
                {currentOrg?.name ?? "Workspace"}
              </span>
              <ChevronsUpDown className="hidden h-3 w-3 text-muted-foreground sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-[10px] uppercase tracking-widest text-muted-foreground">
              Workspaces
            </DropdownMenuLabel>
            {organizations.map((org) => (
              <DropdownMenuItem key={org.id} onSelect={() => switchOrg(org.id)} className="gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded bg-muted font-mono text-[9px]">
                  {org.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="flex-1 truncate text-xs">{org.name}</span>
                {org.id === orgId ? <Badge variant="secondary" className="text-[9px]">current</Badge> : null}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem asChild>
              <Link href="/onboarding" className="text-xs text-muted-foreground">
                + Create workspace
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/settings" className="gap-2 text-xs">
                <Settings className="h-3.5 w-3.5" /> Workspace settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/docs" className="gap-2 text-xs">
                <BookOpen className="h-3.5 w-3.5" /> Documentation
                <ExternalLink className="ml-auto h-3 w-3 text-muted-foreground" />
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full border bg-muted text-[10px] font-semibold" aria-label="Account menu">
              {(user?.full_name || user?.email || "U").slice(0, 1).toUpperCase()}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="space-y-0.5">
              <p className="truncate text-xs font-medium">{user?.full_name || "Account"}</p>
              <p className="truncate text-[10px] font-normal text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/settings" className="gap-2 text-xs">
                <UserRound className="h-3.5 w-3.5" /> Account & workspace
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/docs" className="gap-2 text-xs">
                <BookOpen className="h-3.5 w-3.5" /> Documentation
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logout()} className="gap-2 text-xs text-red-500 focus:text-red-500">
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
