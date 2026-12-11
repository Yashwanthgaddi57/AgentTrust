import type { Metadata } from "next";

import { PageHero } from "@/components/marketing/page-hero";
import { Section } from "@/components/marketing/section";
import { StatusBoard } from "@/components/marketing/status-board";

export const metadata: Metadata = { title: "Status" };

export default function StatusPage() {
  return (
    <>
      <PageHero
        eyebrow="Status"
        title="Reachability, measured now."
        description="Rather than a static green badge, this page probes the control plane and gateway health endpoints from your browser every thirty seconds."
      />
      <Section>
        <StatusBoard />
      </Section>
    </>
  );
}
