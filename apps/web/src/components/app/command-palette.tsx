"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Bot,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  Search,
  ScrollText,
  Settings,
  ShieldHalf,
  Wallet,
  Wrench,
} from "lucide-react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const commands = [
  { href: "/dashboard", label: "Overview", group: "Navigate", icon: LayoutDashboard },
  { href: "/dashboard/agents", label: "Agents", group: "Navigate", icon: Bot },
  { href: "/dashboard/tools", label: "Tools", group: "Navigate", icon: Wrench },
  { href: "/dashboard/policies", label: "Policies", group: "Navigate", icon: ShieldHalf },
  { href: "/dashboard/approvals", label: "Approvals", group: "Navigate", icon: ClipboardCheck },
  { href: "/dashboard/audit", label: "Audit log", group: "Navigate", icon: ScrollText },
  { href: "/dashboard/testing", label: "Agent testing", group: "Navigate", icon: FlaskConical },
  { href: "/dashboard/budgets", label: "Budgets", group: "Navigate", icon: Wallet },
  { href: "/dashboard/playground", label: "Playground", group: "Navigate", icon: ShieldHalf },
  { href: "/dashboard/settings", label: "Settings", group: "Navigate", icon: Settings },
  { href: "/docs", label: "Documentation", group: "Resources", icon: BookOpen },
  { href: "/security", label: "Threat model", group: "Resources", icon: ShieldHalf },
];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const filtered = commands.filter((command) =>
    `${command.label} ${command.group}`.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  function select(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[18%] max-w-lg translate-y-0 gap-0 p-0">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((prev) => Math.min(prev + 1, filtered.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((prev) => Math.max(prev - 1, 0));
              } else if (event.key === "Enter" && filtered[active]) {
                event.preventDefault();
                select(filtered[active].href);
              }
            }}
            placeholder="Search pages and resources…"
            className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">esc</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5 scrollbar-thin">
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-xs text-muted-foreground">No matching pages.</p>
          ) : (
            filtered.map((command, index) => (
              <button
                key={command.href}
                onMouseEnter={() => setActive(index)}
                onClick={() => select(command.href)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs",
                  index === active ? "bg-accent text-foreground" : "text-muted-foreground",
                )}
              >
                <command.icon className="h-3.5 w-3.5" />
                <span className="flex-1">{command.label}</span>
                <span className="text-[10px] text-muted-foreground">{command.group}</span>
                {index === active ? <ArrowRight className="h-3 w-3" /> : null}
              </button>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t px-3 py-2 text-[10px] text-muted-foreground">
          <span>↑↓ navigate · ↵ open</span>
          <Link href="/docs" onClick={() => onOpenChange(false)} className="hover:text-foreground">
            Quick start guide
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
