import { describe, expect, it } from "vitest";
import { isWorking, openEnd, partsText, THREAD_STATE_LABEL, threadTitle, turns } from "./open-end";
import type { ThreadAnswer, ThreadMessage, ThreadView } from "./queries";

const msg = (id: string, role: "user" | "assistant", text: string): ThreadMessage => ({
  id,
  role,
  parts: [{ type: "text", text }],
  waiting: false,
  waitingSince: null,
  withdrawable: false,
});
const answer = (
  prompt: string,
  answerId: string,
  status: ThreadAnswer["status"],
): ThreadAnswer => ({
  runId: `run-${prompt}`,
  promptMessageId: prompt,
  answerMessageId: answerId,
  modelId: "m",
  status,
  usage: null,
  error: null,
  sent: true,
  beside: false,
});
function view(
  path: ThreadMessage[],
  answers: ThreadAnswer[],
  title: string | null = null,
): ThreadView {
  return {
    thread: { id: "t", title, head_message_id: path.at(-1)?.id ?? null } as ThreadView["thread"],
    path,
    answers: new Map(answers.map((a) => [a.promptMessageId, a])),
    compared: new Map(),
    hasBranches: false,
  };
}

describe("openEnd", () => {
  it("is answering while the head's answer runs, and Stop targets it", () => {
    const v = view([msg("q1", "user", "hi")], [answer("q1", "a1", "running")]);
    expect(openEnd(v, [])).toMatchObject({ answering: true, stopRunId: "run-q1", unshown: [] });
  });

  it("is not answering once the answer is done", () => {
    const v = view(
      [msg("q1", "user", "hi"), msg("a1", "assistant", "yo")],
      [answer("q1", "a1", "done")],
    );
    expect(openEnd(v, []).answering).toBe(false);
  });

  it("counts a just-sent message the read doesn't show yet, and stops its answer", () => {
    const sent = [{ threadId: "t", messageId: "q2", runId: "run-q2", text: "more" }];
    const v = view(
      [msg("q1", "user", "hi"), msg("a1", "assistant", "yo")],
      [answer("q1", "a1", "done")],
    );
    expect(openEnd(v, sent)).toMatchObject({ answering: true, stopRunId: "run-q2", unshown: sent });
  });

  it("drops a just-sent message once the read shows it", () => {
    const sent = [{ threadId: "t", messageId: "q1", runId: "run-q1", text: "hi" }];
    const v = view([msg("q1", "user", "hi")], [answer("q1", "a1", "done")]);
    expect(openEnd(v, sent).unshown).toEqual([]);
  });

  it("works before the thread has been read at all", () => {
    const sent = [{ threadId: "t", messageId: "q1", runId: "run-q1", text: "hi" }];
    expect(openEnd(undefined, sent)).toMatchObject({ answering: true, stopRunId: "run-q1" });
  });
});

describe("turns", () => {
  it("pairs each question with its answer and its saved text", () => {
    const v = view(
      [msg("q1", "user", "hi"), msg("a1", "assistant", "yo"), msg("q2", "user", "and?")],
      [answer("q1", "a1", "done"), answer("q2", "a2", "running")],
    );
    expect(turns(v)).toEqual([
      {
        kind: "turn",
        message: v.path[0],
        answer: v.answers.get("q1"),
        saved: v.path[1]?.parts,
        compared: null,
        isLatest: false,
      },
      {
        kind: "turn",
        message: v.path[2],
        answer: v.answers.get("q2"),
        saved: null,
        compared: null,
        isLatest: true,
      },
    ]);
  });

  it("keeps an assistant message that answers no question of ours, such as an import", () => {
    const v = view([msg("x", "assistant", "imported")], []);
    expect(turns(v)).toEqual([{ kind: "message", message: v.path[0] }]);
  });
});

it("titles a thread by its title, else its first message, else New thread", () => {
  expect(threadTitle(view([msg("q", "user", "first")], [], "Named"), [])).toBe("Named");
  expect(threadTitle(view([msg("q", "user", "first")], []), [])).toBe("first");
  expect(
    threadTitle(undefined, [{ threadId: "t", messageId: "m", runId: "r", text: "sent" }]),
  ).toBe("sent");
  expect(threadTitle(view([], []), [])).toBe("New thread");
});

it("labels row states in words, and says nothing for an idle thread", () => {
  expect(THREAD_STATE_LABEL.waiting).toBe("Waiting to send");
  expect(THREAD_STATE_LABEL.idle).toBeNull();
});

it("joins a message's text parts", () => {
  expect(
    partsText([
      { type: "text", text: "a" },
      { type: "text", text: "b" },
    ]),
  ).toBe("ab");
  expect(isWorking("queued") && isWorking("running") && !isWorking("done")).toBe(true);
});
