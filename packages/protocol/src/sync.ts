import { z } from "zod";
import { ErrorBody } from "./errors";
import { Id } from "./ids";
import { Change, ClientOp } from "./ops";

/** Bumped only for breaking changes. The server supports each version for 12 months (§8). */
export const PROTOCOL_VERSION = 1;
export const MAX_OPS_PER_PUSH = 100;

const Seq = z.number().int().nonnegative();

export const Hello = z.object({
  type: z.literal("hello"),
  protocol: z.number().int().positive(),
  lastSeq: Seq,
  /** Raised on every restore; a mismatch means the device must start from a fresh copy (§8). */
  epoch: z.number().int().positive(),
});
export const Push = z.object({
  type: z.literal("push"),
  ops: z.array(ClientOp).min(1).max(MAX_OPS_PER_PUSH),
});
export const Ping = z.object({ type: z.literal("ping") });

export const ClientMessage = z.discriminatedUnion("type", [Hello, Push, Ping]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export const ServerMessage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    epoch: z.number().int().positive(),
    headSeq: Seq,
    /** Models this server can answer with now, best first. Absent from older servers. */
    models: z.array(z.string().max(100)).max(200).optional(),
  }),
  /** Device is too far behind or on another epoch: download a snapshot, then replay the outbox. */
  z.object({ type: z.literal("reset"), epoch: z.number().int().positive(), reason: z.string() }),
  z.object({
    type: z.literal("changes"),
    changes: z.array(Change),
    /** True when this batch brings the device up to date. */
    caughtUp: z.boolean(),
  }),
  z.object({ type: z.literal("ack"), opId: Id, seq: Seq }),
  z.object({ type: z.literal("reject"), opId: Id, error: ErrorBody }),
  z.object({ type: z.literal("error"), error: ErrorBody }),
  z.object({ type: z.literal("pong") }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/** Result of `POST /v1/workspaces/:id/changes`, the fallback when a socket can't stay open. */
export const PushResult = z.object({
  results: z.array(
    z.union([
      z.object({ opId: Id, ok: z.literal(true), seq: Seq }),
      z.object({ opId: Id, ok: z.literal(false), error: ErrorBody }),
    ]),
  ),
});
export type PushResult = z.infer<typeof PushResult>;
