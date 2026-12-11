# Market validation notes

**Status: hypotheses only.** No customer interviews, design partners, revenue, usage data or willingness-to-pay evidence are included in this repository. Nothing below should be repeated as a validated market claim.

## Problem hypothesis

Teams are deploying agents that can take real actions: issue refunds, send email, change infrastructure, read customer records. Controls have focused on prompt safety and output filtering. The unaddressed control is contextual authorization at the moment of action:

- Which agent is acting?
- Is this tool assigned to it?
- Is this action allowed right now, for this resource and these parameters?
- Does a human need to approve it?
- What evidence exists afterwards?

Existing infrastructure authenticates callers but does not answer these questions per request, and agent frameworks do not ship a durable authorization boundary.

## Who feels this first

Hypothesized early adopters:

1. **Platform / AI infrastructure teams** at companies with 50–2,000 employees that already run agents in production or staging.
2. **Security engineering teams** asked to approve agent deployments without a way to enumerate or constrain capabilities.
3. **Fintech, health and B2B SaaS** teams where an agent action can be irreversible or regulated.
4. **Agencies and consultancies** building agent systems for clients that require an audit trail.

These are hypotheses about where the pain is sharpest, not confirmed segments.

## Alternatives today

- **Do nothing / prompt instructions**: cheap, unauditable, bypassable.
- **Cloud provider gateways** (API gateways, service meshes): strong network identity, but no notion of agent intent, approvals or tool-level policy.
- **OPA / Cedar**: excellent policy engines, but no agent identity, approval workflow, tool registry or audit product around them. Teams must build the rest.
- **Agent frameworks' guardrails**: useful for content safety; not an enforcement boundary with a durable decision record.
- **Custom middleware**: common at scale, expensive to maintain, easy to get subtly wrong (replay, digest binding, budget races).

AgentTrust's hypothesis is that teams want the whole boundary — identity, deterministic policy, approvals, budgets and audit — in one deployable unit, with a policy engine they can inspect.

## Differentiation hypothesis

1. **Enforcement, not observation.** The product is judged by whether denied actions never execute.
2. **Deterministic and reproducible.** No LLM in the authorization path; exact policy version recorded.
3. **Approval binding.** Digest-bound single-use tokens instead of a status flag.
4. **Self-host first.** The gateway runs next to workloads; no data-plane dependency on a vendor.
5. **Honest boundaries.** The threat model names bypass paths and residual risk.

## Pricing hypothesis (not validated)

| Plan | Price | Intent |
| --- | --- | --- |
| Developer | $0 | Self-host, core engine, 3 agents |
| Pro | $29/mo | Hosted control plane, approvals, 90-day audit |
| Team | $149/mo | Unlimited agents, advanced RBAC, alerts, CI |
| Enterprise | Custom | SSO, private deployment, custom retention |

Billing is sandbox-only in this release; no payment provider is integrated and no revenue exists. Prices are a configurable starting point for interviews.

## Risks to the thesis

- **Bundling.** Cloud providers or agent platforms may ship "good enough" authorization, reducing willingness to adopt a separate layer.
- **Integration cost.** Removing standing credentials and restricting egress is operational work; teams may prefer a lighter control even if it is weaker.
- **False sense of security.** Heuristic prompt-injection detection could be oversold by competitors, making an honest product look less capable.
- **Procurement.** Security buyers may require certifications this project does not have.
- **Open-source monetization.** Self-hosting is free; hosted value must be compelling enough to convert.

## Validation plan (not yet executed)

1. **Problem interviews (15–20).** AI platform and security engineers; ask for the last agent incident or near-miss and how it was detected/stopped.
2. **Boundary audit.** For each interviewee, map which tools are directly reachable by agents today. If the answer is "most", the integration story is the adoption blocker.
3. **Design partners (3–5).** Deploy the gateway in staging with one high-risk tool; measure denied actions and approval latency.
4. **Willingness to pay.** Ask for a budget owner and a signed pilot, not a compliment.
5. **Retention signal.** Weekly active agents and approval decisions after 30 days.

## What would falsify the thesis

- Teams consistently say their existing API gateway plus prompt instructions is sufficient.
- Removing standing credentials is politically or technically impossible in target accounts.
- Design partners use the audit log but bypass or disable enforcement.
- Nobody will pay for hosted management because self-hosting is "good enough".

Until evidence exists, this document should be treated as a set of explicit assumptions to test, not a market analysis.
