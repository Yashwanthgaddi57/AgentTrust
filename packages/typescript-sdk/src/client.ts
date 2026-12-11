import {
  AgentTrustError,
  GatewayUnavailableError,
  errorFromResponse,
} from "./errors.js";
import type {
  AgentTrustOptions,
  AuthorizeParams,
  DecisionResult,
  ExecuteParams,
  ExecutionResult,
  ToolInfo,
} from "./types.js";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * AgentTrust client.
 *
 * The SDK only calls the enforcement gateway. It never executes tools itself
 * and must not be given downstream service credentials.
 *
 * Do not embed an agent credential in a public/browser application.
 */
export class AgentTrust {
  private readonly gatewayUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AgentTrustOptions) {
    if (!options.gatewayUrl) throw new Error("gatewayUrl is required");
    if (!options.apiKey) throw new Error("apiKey (agent credential) is required");
    this.gatewayUrl = options.gatewayUrl.replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (!this.fetchImpl) {
      throw new Error("No fetch implementation available. Use Node.js 18+ or pass fetchImpl.");
    }
  }

  private headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.apiKey}`,
      "content-type": "application/json",
    };
  }

  private async request(
    method: string,
    path: string,
    body: Record<string, unknown> | undefined,
    retryable: boolean,
  ): Promise<Record<string, unknown>> {
    const attempts = retryable ? this.maxRetries + 1 : 1;
    let lastError: unknown;

    for (let attempt = 0; attempt < attempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(`${this.gatewayUrl}${path}`, {
          method,
          headers: this.headers(),
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
        const text = await response.text();
        let payload: Record<string, unknown> = {};
        try {
          payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
        } catch {
          payload = { message: text.slice(0, 500) };
        }
        if (response.status >= 500 && attempt + 1 < attempts) {
          await sleep(Math.min(2000, 200 * 2 ** attempt));
          continue;
        }
        if (!response.ok) throw errorFromResponse(response.status, payload);
        return payload;
      } catch (error) {
        if (error instanceof AgentTrustError) throw error;
        lastError = error;
        if (attempt + 1 < attempts) {
          await sleep(Math.min(2000, 200 * 2 ** attempt));
          continue;
        }
        throw new GatewayUnavailableError(
          error instanceof Error ? error.message : "Gateway request failed",
        );
      } finally {
        clearTimeout(timer);
      }
    }
    throw new GatewayUnavailableError(
      lastError instanceof Error ? lastError.message : "Gateway request failed",
    );
  }

  async execute(params: ExecuteParams): Promise<ExecutionResult> {
    const body: Record<string, unknown> = {
      tool: params.tool,
      arguments: params.arguments ?? {},
    };
    if (params.idempotencyKey) body.idempotency_key = params.idempotencyKey;
    if (params.approvalToken) body.approval_token = params.approvalToken;
    if (params.correlationId) body.correlation_id = params.correlationId;
    if (params.resource) body.resource = params.resource;
    if (params.action) body.action = params.action;
    if (params.requestedAmountCents !== undefined) {
      body.requested_amount_cents = params.requestedAmountCents;
    }
    return (await this.request(
      "POST",
      "/api/v1/gateway/execute",
      body,
      Boolean(params.idempotencyKey),
    )) as unknown as ExecutionResult;
  }

  async authorize(params: AuthorizeParams): Promise<DecisionResult> {
    const body: Record<string, unknown> = {
      tool: params.tool,
      arguments: params.arguments ?? {},
    };
    if (params.correlationId) body.correlation_id = params.correlationId;
    if (params.resource) body.resource = params.resource;
    if (params.action) body.action = params.action;
    return (await this.request(
      "POST",
      "/api/v1/gateway/authorize",
      body,
      true,
    )) as unknown as DecisionResult;
  }

  async tools(): Promise<ToolInfo[]> {
    const payload = await this.request("GET", "/api/v1/gateway/tools", undefined, true);
    return (payload.tools as ToolInfo[]) ?? [];
  }

  async health(): Promise<Record<string, unknown>> {
    return this.request("GET", "/health", undefined, true);
  }
}
