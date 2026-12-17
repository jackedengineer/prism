import { z } from "zod";
import { Id } from "./ids";

/** 200k characters. Larger content will go to object storage in a later step. */
export const MAX_TEXT = 200_000;

export const TextPart = z.object({ type: z.literal("text"), text: z.string().max(MAX_TEXT) });
export const ReasoningPart = z.object({
  type: z.literal("reasoning"),
  text: z.string().max(MAX_TEXT),
});

const KnownPart = z.discriminatedUnion("type", [TextPart, ReasoningPart]);
/** Unknown part types are kept as-is so older apps can show a plain fallback (§7). */
const UnknownPart = z.looseObject({ type: z.string().min(1).max(40) });
export const MessagePart = z.union([KnownPart, UnknownPart]);
export type MessagePart = z.infer<typeof MessagePart>;

export const Role = z.enum(["user", "assistant"]);

/** A message as stored and synced. Rows never change after they are written. */
export const Message = z.object({
  id: Id,
  threadId: Id,
  parentId: Id.nullable(),
  role: Role,
  parts: z.array(MessagePart).max(100),
  runId: Id.nullable().optional(),
});
export type Message = z.infer<typeof Message>;

/** What a client may append: user messages with text parts only, for now. */
export const UserMessage = z.object({
  id: Id,
  threadId: Id,
  parentId: Id.nullable(),
  role: z.literal("user"),
  parts: z.array(TextPart).min(1).max(20),
});
export type UserMessage = z.infer<typeof UserMessage>;
