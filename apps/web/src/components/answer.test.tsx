// @vitest-environment node

import type { ThreadAnswer } from "@prism/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnswerNotice } from "./answer";

const answer = (status: ThreadAnswer["status"]): ThreadAnswer => ({
  runId: "r",
  promptMessageId: "p",
  answerMessageId: "a",
  modelId: "sim/cutoff",
  status,
  usage: null,
  error: null,
  sent: true,
  beside: false,
});

const buttons = (status: ThreadAnswer["status"], hasText: boolean, isLatest = true) =>
  [
    ...renderToStaticMarkup(
      <AnswerNotice
        answer={answer(status)}
        hasText={hasText}
        isLatest={isLatest}
        onRetry={() => {}}
        onContinue={() => {}}
      />,
    ).matchAll(/<button[^>]*>([^<]+)<\/button>/g),
  ].map((m) => m[1]);

describe("answer notice", () => {
  it("offers to continue an answer that stopped early, then to start again", () => {
    expect(buttons("interrupted", true)).toEqual(["Continue", "Try again"]);
  });

  it("only offers to start again when there is nothing to continue from", () => {
    expect(buttons("interrupted", false)).toEqual(["Try again"]);
    expect(buttons("stopped", true)).toEqual(["Try again"]);
    expect(buttons("failed", false)).toEqual(["Try again"]);
  });

  it("offers nothing on an earlier answer", () => {
    expect(buttons("interrupted", true, false)).toEqual([]);
    expect(buttons("blocked", false, false)).toEqual([]);
  });

  it("offers to try again after a declined answer, since another model may answer", () => {
    expect(buttons("blocked", false)).toEqual(["Try again"]);
  });
});
