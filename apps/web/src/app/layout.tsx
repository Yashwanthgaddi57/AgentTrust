import type { Metadata } from "next";

import { Providers } from "@/app/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "AgentTrust — Trust Every Agent. Control Every Action.",
    template: "%s — AgentTrust",
  },
  description:
    "AgentTrust provides identity, runtime authorization, security policies, human approvals and auditability for autonomous AI systems.",
  metadataBase: new URL("http://localhost:3000"),
  robots: { index: true, follow: true },
  openGraph: {
    title: "AgentTrust — Trust Every Agent. Control Every Action.",
    description:
      "The security and authorization layer for autonomous AI. Default-deny enforcement for AI agent tool calls.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
