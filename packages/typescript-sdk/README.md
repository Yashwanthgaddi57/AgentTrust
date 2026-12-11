# @agenttrust/sdk (TypeScript)

TypeScript SDK for **AgentTrust** — runtime authorization for AI agent tool calls.

The SDK calls the enforcement gateway only. It never executes tools itself and
must never be given downstream service credentials.

> Do not embed an agent credential in a public browser application. Use this SDK
> server-side (Node.js) or behind your own authenticated backend.

## Install

```bash
npm install ./packages/typescript-sdk
```

## Usage

```ts
import { AgentTrust } from "@agenttrust/sdk";

const client = new AgentTrust({
  gatewayUrl: "http://localhost:8080",
  apiKey: process.env.AGENTTRUST_API_KEY!,
});

const result = await client.execute({
  tool: "send_simulated_email",
  arguments: { recipient: "example@example.com", subject: "Demo" },
  idempotencyKey: "email-001",
});

console.log(result.decision);        // "ALLOW" | "DENY" | "REQUIRE_APPROVAL"
console.log(result.execution_status); // "EXECUTED" | "NOT_EXECUTED" | ...
```

`DENY` and `REQUIRE_APPROVAL` are returned as data, not thrown: the tool was not
executed. `throw` is reserved for transport and authentication failures.

## Approvals

```ts
const result = await client.execute({
  tool: "create_purchase_order",
  arguments: { amount: 750, currency: "USD" },
});

if (result.decision === "REQUIRE_APPROVAL") {
  // A human approves in the AgentTrust dashboard / API, then the single-use
  // approval token is supplied to the agent.
  const approved = await client.execute({
    tool: "create_purchase_order",
    arguments: { amount: 750, currency: "USD" },
    approvalToken,
  });
}
```

## Build & test

```bash
npm install
npm run build
npm test
```
