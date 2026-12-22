import { z } from "zod";
import { Id } from "./ids";

export const ReportReason = z.enum(["dangerous", "hateful", "sexual", "private", "wrong", "other"]);
export type ReportReason = z.infer<typeof ReportReason>;

export const MAX_REPORT_NOTE = 2_000;

/**
 * `POST /v1/reports`. Names the answer and says what is wrong with it. The words come from the
 * server's own copy, so a report always shows what was really said.
 */
export const ContentReport = z.object({
  /** Made on the device, so sending twice records one report. */
  id: Id,
  workspaceId: Id,
  runId: Id,
  reason: ReportReason,
  note: z.string().trim().max(MAX_REPORT_NOTE).optional(),
});
export type ContentReport = z.infer<typeof ContentReport>;
