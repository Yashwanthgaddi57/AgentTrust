import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Blog" };

const posts = [
  {
    slug: "runtime-authorization",
    title: "Your agent's API key is the vulnerability",
    date: "2026-11-18",
    readingTime: "6 min read",
    summary:
      "Most agent security focuses on the prompt. The durable control is the moment a plan becomes an API call — and that requires authorization, not classification.",
    tag: "Architecture",
  },
  {
    slug: "default-deny",
    title: "Default deny is a design decision, not a config flag",
    date: "2026-11-26",
    readingTime: "5 min read",
    summary:
      "Deny-overrides and empty-policy-denies sound simple. Getting conflict resolution, reason codes and audit records right is what makes them usable at 3am.",
    tag: "Policy",
  },
  {
    slug: "approval-binding",
    title: "Approvals that cannot be replayed",
    date: "2026-12-02",
    readingTime: "7 min read",
    summary:
      "A human clicking approve is not a security control if the approved request can be swapped afterwards. Binding approval to a request digest is the difference.",
    tag: "Security",
  },
];

export default function BlogPage() {
  return (
    <>
      <PageHero
        eyebrow="Blog"
        title="Notes on constraining autonomous systems."
        description="Engineering write-ups about enforcement, policy semantics and the parts of agent security that are easy to get subtly wrong."
      />
      <Section>
        <div className="grid gap-4 md:grid-cols-3">
          {posts.map((post) => (
            <Link
              key={post.slug}
              href={`/blog/${post.slug}`}
              className="group flex flex-col rounded-xl border bg-card p-5 transition-colors hover:border-primary/40"
            >
              <span className="w-fit rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                {post.tag}
              </span>
              <h2 className="mt-3 text-sm font-semibold leading-6 group-hover:text-primary">{post.title}</h2>
              <p className="mt-2 flex-1 text-[11px] leading-6 text-muted-foreground">{post.summary}</p>
              <div className="mt-4 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{post.date}</span>
                <span className="inline-flex items-center gap-1">
                  Read <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}
