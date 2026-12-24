import { z } from "zod";
import { Id } from "./ids";
import { type MessagePart, Role } from "./messages";
import { RunStatus } from "./runs";

/** Rows as stored on the server and on devices. Snake case matches the SQLite columns. */
export const ThreadRow = z.object({
  id: Id,
  title: z.string().nullable(),
  title_source: z.enum(["auto", "user"]),
  head_message_id: Id.nullable(),
  pinned: z.number().int(),
  created_at: z.number().int(),
  last_activity_at: z.number().int(),
  last_read_at: z.number().int(),
  deleted_at: z.number().int().nullable(),
});
export type ThreadRow = z.infer<typeof ThreadRow>;

export const MessageRow = z.object({
  id: Id,
  thread_id: Id,
  parent_id: Id.nullable(),
  role: Role,
  /** JSON-encoded MessagePart[]. */
  parts: z.string(),
  run_id: Id.nullable(),
  created_seq: z.number().int(),
});
export type MessageRow = z.infer<typeof MessageRow>;

export const RunRow = z.object({
  id: Id,
  thread_id: Id,
  prompt_message_id: Id,
  answer_message_id: Id,
  model_id: z.string(),
  status: RunStatus,
  usage: z.string().nullable(),
  error: z.string().nullable(),
  /** 1 when it was asked for beside the question's other answers. Absent from older servers. */
  beside: z.number().int().optional(),
});
export type RunRow = z.infer<typeof RunRow>;

export const DraftRow = z.object({
  thread_key: z.string(),
  device_id: Id,
  text: z.string(),
  updated_at: z.number().int(),
});
export type DraftRow = z.infer<typeof DraftRow>;

/** A full copy of a workspace, for new devices and after a restore (§8). */
export const Snapshot = z.object({
  epoch: z.number().int().positive(),
  seq: z.number().int().nonnegative(),
  threads: z.array(ThreadRow),
  messages: z.array(MessageRow),
  runs: z.array(RunRow),
  drafts: z.array(DraftRow),
  settings: z.record(z.string(), z.string()),
});
export type Snapshot = z.infer<typeof Snapshot>;

export function partsOf(row: MessageRow): MessagePart[] {
  return JSON.parse(row.parts) as MessagePart[];
}
