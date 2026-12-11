import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";

import { AgentTrust, AuthenticationError } from "../dist/index.js";

let server;
let baseUrl;
const calls = [];

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      calls.push({ url: req.url, body });
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/v1/gateway/execute") {
        if (req.headers.authorization !== "Bearer good") {
          res.statusCode = 401;
          res.end(JSON.stringify({ code: "CREDENTIAL_INVALID", message: "bad token" }));
          return;
        }
        res.end(
          JSON.stringify({
            request_id: "req_1",
            correlation_id: "cor_1",
            decision: "ALLOW",
            reason_code: "OK",
            reason: "allowed",
            execution_status: "EXECUTED",
            firewall_actions: [],
            latency_ms: 2,
            result: { simulated: true },
            simulated: true,
          }),
        );
        return;
      }
      if (req.url === "/api/v1/gateway/tools") {
        res.end(JSON.stringify({ tools: [{ name: "read_product_catalogue" }] }));
        return;
      }
      res.end(JSON.stringify({ status: "ok" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test("execute returns a typed result", async () => {
  const client = new AgentTrust({ gatewayUrl: baseUrl, apiKey: "good", maxRetries: 0 });
  const result = await client.execute({
    tool: "read_product_catalogue",
    arguments: {},
    idempotencyKey: "k1",
  });
  assert.equal(result.decision, "ALLOW");
  assert.equal(result.simulated, true);
});

test("authorization header is sent and errors throw", async () => {
  const client = new AgentTrust({ gatewayUrl: baseUrl, apiKey: "bad", maxRetries: 0 });
  await assert.rejects(
    () => client.execute({ tool: "read_product_catalogue", arguments: {} }),
    (error) => error instanceof AuthenticationError,
  );
});

test("tools lists authorized tools", async () => {
  const client = new AgentTrust({ gatewayUrl: baseUrl, apiKey: "good", maxRetries: 0 });
  const tools = await client.tools();
  assert.equal(tools[0].name, "read_product_catalogue");
});
