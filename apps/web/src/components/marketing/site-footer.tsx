import Link from "next/link";

import { Brand } from "@/components/brand";

const columns = [
  {
    title: "Product",
    links: [
      { href: "/platform", label: "Platform" },
      { href: "/agent-security", label: "Agent Security" },
      { href: "/agent-identity", label: "Agent Identity" },
      { href: "/policy-engine", label: "Policy Engine" },
      { href: "/ai-gateway", label: "AI Gateway" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Developers",
    links: [
      { href: "/docs", label: "Documentation" },
      { href: "/developer-sdk", label: "SDKs & CLI" },
      { href: "/integrations", label: "Integrations" },
      { href: "/agent-testing", label: "Agent Testing" },
      { href: "/observability", label: "Observability" },
      { href: "/open-source", label: "Open Source" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/contact", label: "Contact" },
      { href: "/blog", label: "Blog" },
      { href: "/changelog", label: "Changelog" },
      { href: "/status", label: "Status" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/security", label: "Security" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t bg-card/40">
      <div className="container py-12">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div>
            <Brand />
            <p className="mt-3 max-w-xs text-xs leading-6 text-muted-foreground">
              Trust Every Agent. Control Every Action. Identity, runtime authorization, approvals and
              auditability for autonomous AI systems.
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] text-muted-foreground">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-500" />
              Self-hosted and open source
            </div>
          </div>
          {columns.map((column) => (
            <div key={column.title}>
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                {column.title}
              </p>
              <ul className="mt-3 space-y-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t pt-6 text-[11px] text-muted-foreground sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} AgentTrust contributors. Apache-2.0 licensed.</p>
          <p>
            AgentTrust is a developer infrastructure project. It is not certified, independently audited or a
            substitute for your own security review.
          </p>
        </div>
      </div>
    </footer>
  );
}
