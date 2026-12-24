import { z } from "zod";
import { Id } from "./ids";
import { Message, UserMessage } from "./messages";
import { RunStatus, Usage } from "./runs";

const Title = z
  .string()
  .max(200)
  .refine((t) => t.trim().length > 0, "Title cannot be blank");

/** Fields every change carries. `at` is the device clock, for display only; order comes from the server. */
const Envelope = {
  opId: Id,
  deviceId: Id,
  at: z.number().int().nonnegative(),
};

// ---- Changes a device may send (architecture §8: a fixed list) ----

export const ThreadCreate = z.object({
  ...Envelope,
  type: z.literal("thread.create"),
  threadId: Id,
  title: Title.nullable(),
});
export const ThreadRename = z.object({
  ...Envelope,
  type: z.literal("thread.rename"),
  threadId: Id,
  title: Title,
});
export const ThreadPin = z.object({
  ...Envelope,
  type: z.literal("thread.pin"),
  threadId: Id,
  pinned: z.boolean(),
});
export const ThreadRead = z.object({
  ...Envelope,
  type: z.literal("thread.read"),
  threadId: Id,
  readAt: z.number().int().nonnegative(),
});
/** Only a user action moves the open end of a thread (§7). */
export const ThreadSetHead = z.object({
  ...Envelope,
  type: z.literal("thread.setHead"),
  threadId: Id,
  headMessageId: Id,
});
export const ThreadDelete = z.object({
  ...Envelope,
  type: z.literal("thread.delete"),
  threadId: Id,
});

export const MessageAppend = z.object({
  ...Envelope,
  type: z.literal("message.append"),
  message: UserMessage,
});

export const DraftUpsert = z.object({
  ...Envelope,
  type: z.literal("draft.upsert"),
  /** null means the draft for a new thread. */
  threadId: Id.nullable(),
  text: z.string().max(200_000),
});
export const DraftDelete = z.object({
  ...Envelope,
  type: z.literal("draft.delete"),
  threadId: Id.nullable(),
});

/**
 * `defaultModel`: a model id. `compareModels`: the models every message goes to at once, as
 * ids with commas between them, or empty when one model answers. `consent.<company>`: the version of the wording the person said
 * yes to, or empty once they take it back. The server refuses any other key; devices accept
 * them, so a setting added later doesn't stop an older app from syncing.
 */
export const SettingSet = z.object({
  ...Envelope,
  type: z.literal("setting.set"),
  key: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9.-]*$/)
    .max(64),
  value: z.string().max(200),
});

export const ModelId = z
  .string()
  .regex(/^[a-z0-9-]+\/[a-z0-9.:-]+$/, "Model ids look like provider/model")
  .max(100);

/** Starting an answer is a change, so it is ordered after the message it depends on (§8). */
export const RunStart = z.object({
  ...Envelope,
  type: z.literal("run.start"),
  runId: Id,
  threadId: Id,
  promptMessageId: Id,
  answerMessageId: Id,
  modelId: ModelId,
  /**
   * An earlier answer to the same question that stopped early. The new answer starts with its
   * text and the model carries on from there; only the new words are charged.
   */
  continueMessageId: Id.optional(),
  /**
   * Shown next to the answers this question already has, not in their place: several models
   * asked at once, or another model asked for a second opinion. Without it a new answer takes
   * the place of what is shown, as trying again does. Older apps leave it out.
   */
  beside: z.literal(true).optional(),
});

/** How many models may answer one question side by side (architecture §10, Comparing). */
export const MAX_COMPARED = 4;
export const RunStop = z.object({ ...Envelope, type: z.literal("run.stop"), runId: Id });

export const ClientOp = z.discriminatedUnion("type", [
  ThreadCreate,
  ThreadRename,
  ThreadPin,
  ThreadRead,
  ThreadSetHead,
  ThreadDelete,
  MessageAppend,
  DraftUpsert,
  DraftDelete,
  SettingSet,
  RunStart,
  RunStop,
]);
export type ClientOp = z.infer<typeof ClientOp>;
export type ClientOpType = ClientOp["type"];

// ---- Changes only the server writes ----

export const ServerMessageAppend = z.object({
  type: z.literal("message.append"),
  message: Message,
});
export const ServerRunUpdate = z.object({
  type: z.literal("run.update"),
  runId: Id,
  threadId: Id,
  status: RunStatus,
  usage: Usage.optional(),
  error: z.string().max(500).optional(),
});

/** A change as recorded in the workspace log, in server order. */
export const Change = z.object({
  seq: z.number().int().positive(),
  /** Device op id, or null for changes the server made itself. */
  opId: Id.nullable(),
  deviceId: Id.nullable(),
  at: z.number().int().nonnegative(),
  op: z.union([ClientOp, ServerMessageAppend, ServerRunUpdate]),
});
export type Change = z.infer<typeof Change>;
