import { z } from "zod";

export const ErrorCode = z.enum([
  "bad_request",
  "unauthorized",
  /** Only from a refresh: the account is gone, so the device erases its own copy. */
  "account_deleted",
  "forbidden",
  "not_found",
  "conflict",
  "rate_limited",
  "unsupported_protocol",
  "unavailable",
  "internal",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** One error shape everywhere. `message` is safe to show to the user (architecture §17). */
export const ErrorBody = z.object({
  code: ErrorCode,
  message: z.string().max(500),
  retryable: z.boolean(),
  action: z.enum(["retry", "update_app", "sign_in", "reload"]).optional(),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** The body of every HTTP error. */
export const ErrorResponse = z.object({ error: ErrorBody });
