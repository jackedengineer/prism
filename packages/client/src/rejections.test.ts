import type { ClientOp } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { describeRejection } from "./rejections";

const env = () => ({ opId: uuidv7(), deviceId: uuidv7(), at: 1 });
const error = {
  code: "bad_request" as const,
  message: "That message is too long.",
  retryable: false,
};

describe("describeRejection", () => {
  it("offers a refused message's text to copy, since it is no longer anywhere else", () => {
    const threadId = uuidv7();
    const op = {
      ...env(),
      type: "message.append",
      message: {
        id: uuidv7(),
        threadId,
        parentId: null,
        role: "user",
        parts: [
          { type: "text", text: "First part. " },
          { type: "text", text: "Second part." },
        ],
      },
    } as ClientOp;
    expect(describeRejection({ op, error })).toEqual({
      title: "Your message wasn't saved",
      reason: "That message is too long.",
      copyText: "First part. Second part.",
      threadId,
    });
  });

  it("says an answer couldn't start, and has nothing to copy", () => {
    const threadId = uuidv7();
    const op = {
      ...env(),
      type: "run.start",
      runId: uuidv7(),
      threadId,
      promptMessageId: uuidv7(),
      answerMessageId: uuidv7(),
      modelId: "sim/echo",
    } as ClientOp;
    expect(describeRejection({ op, error })).toMatchObject({
      title: "The answer couldn't start",
      copyText: null,
      threadId,
    });
  });

  it("keeps a refused draft's text and a refused rename's title", () => {
    const draft = {
      ...env(),
      type: "draft.upsert",
      threadId: null,
      text: "half a thought",
    } as ClientOp;
    expect(describeRejection({ op: draft, error }).copyText).toBe("half a thought");
    const rename = {
      ...env(),
      type: "thread.rename",
      threadId: uuidv7(),
      title: "Pricing",
    } as ClientOp;
    expect(describeRejection({ op: rename, error })).toMatchObject({
      title: "The new name wasn't saved",
      copyText: "Pricing",
    });
  });
});
