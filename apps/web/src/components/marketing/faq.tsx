import { ChevronDown } from "lucide-react";

const faqs = [
  {
    question: "Is AgentTrust a chatbot or an LLM wrapper?",
    answer:
      "No. AgentTrust is an enforcement layer. Decisions are made by a deterministic policy engine, not an LLM. The gateway can only execute a protected tool after an explicit ALLOW decision, and every decision is written to an audit log.",
  },
  {
    question: "What exactly does the gateway protect?",
    answer:
      "It protects tool calls that are routed through it. Agents hold a short-lived AgentTrust credential and no downstream credentials. If a downstream tool remains directly reachable by an agent with its own credentials, the gateway cannot stop that path — the enforcement boundary is documented in the threat model.",
  },
  {
    question: "How are denials enforced?",
    answer:
      "The gateway resolves the tool, validates parameters, evaluates the policy, applies security controls and checks budgets before calling the executor. Execution happens only after ALLOW. Deny rules always override allow rules and an empty policy denies everything.",
  },
  {
    question: "Do I need to run Open Policy Agent or Cedar?",
    answer:
      "This release ships a built-in deterministic evaluator so the gateway has no external policy dependency. The policy document format is stable and an OPA/Cedar adapter is a planned integration; the authoritative decision path stays deterministic either way.",
  },
  {
    question: "What happens when a human approval is required?",
    answer:
      "Nothing executes. AgentTrust creates an approval request bound to the exact agent, tool, resource, parameters and policy version. Approval issues a single-use token bound to the request digest. Changing any parameter invalidates the approval.",
  },
  {
    question: "Can one organization see another organization's data?",
    answer:
      "Every tenant-scoped query is filtered by the authenticated organization, and cross-organization resource ids are rejected. Regression tests exercise tenant isolation. Database row-level security is documented as a hardening step, not a current guarantee.",
  },
  {
    question: "Does AgentTrust detect every prompt injection?",
    answer:
      "No, and it does not claim to. Prompt-injection heuristics are one signal among deterministic controls. They have false positives and false negatives. Authorization decisions remain deterministic and independent of those signals.",
  },
  {
    question: "Can I self-host it?",
    answer:
      "Yes. Docker Compose brings up the web app, control plane, gateway, PostgreSQL and Redis. The gateway is a separate deployable service. Managed deployment guidance is included, but this project has not been through an independent security audit.",
  },
];

export function Faq() {
  return (
    <div className="divide-y rounded-xl border bg-card">
      {faqs.map((faq) => (
        <details key={faq.question} className="group px-5 py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
            {faq.question}
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-2 max-w-3xl text-xs leading-6 text-muted-foreground">{faq.answer}</p>
        </details>
      ))}
    </div>
  );
}
