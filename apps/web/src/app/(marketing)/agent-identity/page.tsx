import type { Metadata } from "next";
import { BadgeCheck, Clock, FileKey2, Fingerprint, KeyRound, RefreshCw, ShieldOff, UserCheck } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Agent Identity" };

export default function AgentIdentityPage() {
  return (
    <ProductPage
      eyebrow="Agent Identity"
      title="Machine identity your gateway can verify, not just a shared API key."
      description="Every agent gets a unique identity, an owner, a project, an environment and a short-lived signed credential. Revocation takes effect on the next request."
      features={[
        { icon: Fingerprint, title: "Unique agent IDs", detail: "Opaque, unguessable identifiers with organization, project and environment scope." },
        { icon: KeyRound, title: "RS256 credentials", detail: "Signed JWTs with issuer, audience, expiry and a unique token id." },
        { icon: Clock, title: "Short lifetimes", detail: "Credentials default to one hour. Issue shorter tokens for high-risk agents." },
        { icon: ShieldOff, title: "Immediate revocation", detail: "Revocation is checked in Redis and authoritatively in the database." },
        { icon: RefreshCw, title: "Rotation", detail: "Rotate credentials without downtime; old tokens stop working immediately." },
        { icon: UserCheck, title: "Ownership", detail: "Each agent has an accountable owner inside the organization." },
      ]}
      bullets={[
        "JWKS endpoint for external verification",
        "Hashed fingerprints stored — raw credentials are shown once",
        "Signed agent passports with capabilities, scopes and validity",
        "Suspension, revocation and re-issuance are audited",
      ]}
      code={{
        language: "bash",
        filename: "issue a credential",
        code: `curl -X POST $CONTROL/api/v1/agents/$AGENT_ID/credentials \\
  -H "authorization: Bearer $ACCESS_TOKEN" \\
  -H "x-organization-id: $ORG_ID"

# {
#   "token": "eyJhbGciOiJSUzI1NiIs...",   <- shown once
#   "expires_at": "2026-12-04T07:38:23Z",
#   "credential": { "jti": "...", "scopes": ["gateway:execute"] }
# }`,
      }}
      sections={[
        { title: "Internal identity only", detail: "An agent passport is signed by AgentTrust and proves internal identity. It is not a legal, government or third-party identity document." },
        { title: "Revocation cache", detail: "Redis provides a fast deny-list. The database remains authoritative, so a cold cache cannot resurrect a revoked credential." },
        { title: "Scopes", detail: "Credentials carry the union of scopes required by assigned tools. Missing scopes are rejected before policy evaluation." },
        { title: "No downgrade in transit", detail: "Verify the issuer and audience explicitly. The gateway rejects tokens minted for a different audience." },
      ]}
    />
  );
}
