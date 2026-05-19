export class BridgeError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(message: string, options: { code: string; statusCode: number; details?: unknown }) {
    super(message);
    this.name = "BridgeError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
  }
}

export function bridgeError(
  code: string,
  statusCode: number,
  message: string,
  details?: unknown,
): BridgeError {
  return new BridgeError(message, { code, statusCode, details });
}

export function asBridgeError(error: unknown): BridgeError {
  if (error instanceof BridgeError) {
    return error;
  }

  if (error instanceof Error) {
    return bridgeError("internal_error", 500, error.message);
  }

  return bridgeError("internal_error", 500, "Unknown bridge error");
}
