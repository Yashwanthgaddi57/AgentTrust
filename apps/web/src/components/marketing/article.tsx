import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function Article({
  title,
  date,
  readingTime,
  summary,
  children,
}: {
  title: string;
  date: string;
  readingTime: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <article className="container max-w-3xl py-14">
      <Link href="/blog" className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3 w-3" /> All posts
      </Link>
      <p className="mt-6 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {date} · {readingTime}
      </p>
      <h1 className="mt-3 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 text-sm leading-7 text-muted-foreground">{summary}</p>
      <div className="mt-8 space-y-5 border-t pt-8 text-sm leading-7 text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-foreground [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-foreground [&_ul]:space-y-2">
        {children}
      </div>
      <div className="mt-10 rounded-xl border bg-card p-5 text-xs leading-6 text-muted-foreground">
        Written by the AgentTrust maintainers. Code and behavior described here refer to this repository at the
        time of writing. See the changelog for later changes.
      </div>
    </article>
  );
}
