export class AgentTrustError extends Error {
  readonly code: string;
  readonly statusCode?: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    options: { code?: string; statusCode?: number; details?: Record<string, unknown> } = {},
  ) {
    super(message);
    this.name = "AgentTrustError";
    this.code = options.code ?? "AGENTTRUST_ERROR";
    this.statusCode = options.statusCode;
    this.details = options.details;
  }
}

export class AuthenticationError extends AgentTrustError {}
export class PermissionDeniedError extends AgentTrustError {}
export class ValidationError extends AgentTrustError {}
export class GatewayUnavailableError extends AgentTrustError {}

const STATUS_MAP: Record<number, typeof AgentTrustError> = {
  400: AgentTrustError,
  401: AuthenticationError,
  403: PermissionDeniedError,
  404: AgentTrustError,
  409: AgentTrustError,
  422: ValidationError,
  429: AgentTrustError,
  500: GatewayUnavailableError,
  502: GatewayUnavailableError,
  503: GatewayUnavailableError,
  504: GatewayUnavailableError,
};

export function errorFromResponse(
  statusCode: number,
  body: Record<string, unknown>,
): AgentTrustError {
  const Ctor = STATUS_MAP[statusCode] ?? AgentTrustError;
  return new Ctor(String(body.message ?? `AgentTrust returned HTTP ${statusCode}`), {
    code: String(body.code ?? "HTTP_ERROR"),
    statusCode,
    details: (body.details as Record<string, unknown>) ?? {},
  });
}
