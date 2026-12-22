import type { ErrorBody, ErrorCode } from "@prism/protocol";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  account_deleted: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  unsupported_protocol: 426,
  unavailable: 503,
  internal: 500,
};

export class HttpError extends Error {
  constructor(
    readonly body: ErrorBody,
    readonly status = STATUS[body.code],
  ) {
    super(body.message);
    this.name = "HttpError";
  }
}

export function fail(
  code: ErrorCode,
  message: string,
  extra: Partial<Pick<ErrorBody, "retryable" | "action">> = {},
): HttpError {
  return new HttpError({
    code,
    message,
    retryable: extra.retryable ?? (code === "unavailable" || code === "rate_limited"),
    ...(extra.action ? { action: extra.action } : {}),
  });
}

/** What a device of a deleted account hears. Asking for a new token tells it the rest. */
export const workspaceGone = () =>
  fail("unauthorized", "Please sign in again.", { action: "sign_in" });

export function errorResponse(err: HttpError, headers: HeadersInit = {}): Response {
  return Response.json({ error: err.body }, { status: err.status, headers });
}
