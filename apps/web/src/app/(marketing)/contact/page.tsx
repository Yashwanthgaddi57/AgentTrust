import type { Metadata } from "next";
import { BookOpen, Github, Mail, ShieldAlert } from "lucide-react";

import { ContactForm } from "@/components/marketing/contact-form";
import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the people who built the boundary."
        description="Deployment questions, integration help, security reports and commercial enquiries all go to the same place. This is a small open-source project; expect a human reply, not an SLA."
      />
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="rounded-xl border bg-card p-6">
            <ContactForm />
          </div>
          <div className="space-y-3">
            {[
              { icon: Mail, title: "General enquiries", detail: "hello@example.com (placeholder — replace before publishing)" },
              { icon: ShieldAlert, title: "Security reports", detail: "Private disclosure only. See the Security page for the process." },
              { icon: Github, title: "Issues & feature requests", detail: "Open an issue in the repository for non-sensitive topics." },
              { icon: BookOpen, title: "Support", detail: "Community support is best-effort. Paid plans include priority channels." },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border bg-card p-4">
                <item.icon className="h-4 w-4 text-primary" />
                <p className="mt-2 text-xs font-semibold">{item.title}</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.detail}</p>
              </div>
            ))}
            <div className="rounded-xl border bg-muted/40 p-4 text-[11px] leading-5 text-muted-foreground">
              Please do not include production credentials, customer data or exploit details in a general
              enquiry. Use the security disclosure channel for vulnerabilities.
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}
