import Link from "next/link";

import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-6 w-6", className)} aria-hidden>
      <defs>
        <linearGradient id="at-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5 27 7v9.2c0 6.4-4.3 11.5-11 13.3-6.7-1.8-11-6.9-11-13.3V7L16 2.5Z"
        fill="url(#at-grad)"
        opacity="0.16"
      />
      <path
        d="M16 3.9 25.6 7.9v8.3c0 5.5-3.6 9.9-9.6 11.6-6-1.7-9.6-6.1-9.6-11.6V7.9L16 3.9Z"
        stroke="url(#at-grad)"
        strokeWidth="1.6"
        fill="none"
      />
      <path d="M11.6 16.2 14.6 19l5.9-6.2" stroke="url(#at-grad)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function Brand({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <BrandMark />
      <span>AgentTrust</span>
    </Link>
  );
}
