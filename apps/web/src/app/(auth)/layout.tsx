import Link from "next/link";

import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="pointer-events-none absolute inset-0 grid-background opacity-60" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-primary/10 to-transparent" />
      <header className="relative container flex h-14 items-center justify-between">
        <Brand />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/" className="text-xs text-muted-foreground hover:text-foreground">
            Back to site
          </Link>
        </div>
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 py-10">{children}</main>
      <footer className="relative container flex flex-wrap items-center justify-between gap-2 py-6 text-[11px] text-muted-foreground">
        <p>© {new Date().getFullYear()} AgentTrust contributors</p>
        <div className="flex gap-4">
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
          <Link href="/security" className="hover:text-foreground">Security</Link>
        </div>
      </footer>
    </div>
  );
}
