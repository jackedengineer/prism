/**
 * A stand-in for Anthropic's Messages API, with the same wire format as the real one. It costs
 * nothing, needs no key, and refuses requests the real one refuses (an empty message, a
 * prefilled answer, a sampling setting). Words in square brackets in the last message pick what
 * it does; see `scenario`. Used by the API tests in-process and by the browser tests over HTTP.
 */

interface Block {
  type: string;
  text?: string;
}
interface Body {
  model: string;
  max_tokens: number;
  stream?: boolean;
  system?: string | Block[];
  messages: { role: string; content: string | Block[] }[];
  fallbacks?: unknown;
  [key: string]: unknown;
}
type Event = { type: string; [key: string]: unknown };

const MODELS = new Set(["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]);
const INPUT_TOKENS = 100;
const OUTPUT_TOKENS = 60;

export async function fakeAnthropic(request: Request): Promise<Response> {
  if (new URL(request.url).pathname !== "/v1/messages") return failure(404, "not_found_error");
  if (!request.headers.get("authorization")?.startsWith("Bearer "))
    return failure(401, "authentication_error");
  const body = (await request.json()) as Body;
  const asked = textOf(body.messages.at(-1)?.content ?? "");
  const problem = validate(body);
  // The real API can quote the request back in an error, so this one always does.
  if (problem) return failure(400, "invalid_request_error", `${problem}: ${asked}`);
  if (asked.includes("[overloaded]")) return failure(529, "overloaded_error", asked);
  // One model of several asked at once: "[haiku:overloaded]" fails only Haiku.
  if (said(asked, body.model, "overloaded")) return failure(529, "overloaded_error", asked);
  if (asked.includes("[no-credit]")) return failure(402, "billing_error", asked);
  if (asked.includes("[rate-limited]")) return failure(429, "rate_limit_error", asked);
  return sse(scenario(asked, body), request.signal);
}

/** A thread's opening question, so an answer can show that the whole thread was sent. */
function scenario(asked: string, body: Body): { events: Event[]; hang?: boolean; gapMs?: number } {
  const model = body.model;
  const fallback = model.includes("sonnet") ? "claude-sonnet-5-5" : "claude-opus-5-5";
  const start = (m = model): Event => ({
    type: "message_start",
    message: {
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: m,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: usage(1),
    },
  });
  const thinking: Event[] = [
    { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
    {
      type: "content_block_delta",
      index: 0,
      delta: { type: "thinking_delta", thinking: "", estimated_tokens: 50 },
    },
    {
      type: "content_block_delta",
      index: 0,
      delta: { type: "thinking_delta", thinking: "", estimated_tokens: null },
    },
    { type: "content_block_stop", index: 0 },
  ];
  const words = (text: string, index = 1): Event[] => [
    { type: "content_block_start", index, content_block: { type: "text", text: "" } },
    ...text.split(/(?<= )/).map((w) => ({
      type: "content_block_delta",
      index,
      delta: { type: "text_delta", text: w },
    })),
    { type: "content_block_stop", index },
  ];
  const end = (
    stop: string,
    iterations: unknown[] = [iteration("message", model)],
    category: string | null = null,
  ): Event[] => [
    {
      type: "message_delta",
      delta: {
        stop_reason: stop,
        stop_sequence: null,
        stop_details: stop === "refusal" ? { type: "refusal", category } : null,
      },
      usage: { ...usage(OUTPUT_TOKENS), iterations },
    },
    { type: "message_stop" },
  ];

  if (asked.includes("[think-forever]"))
    return { events: [start(), ...thinking.slice(0, 2)], hang: true };
  const handOver = (index: number, category: string): Event[] => [
    {
      type: "content_block_start",
      index,
      content_block: {
        type: "fallback",
        from: { model },
        to: { model: fallback },
        trigger: { type: "refusal", category },
      },
    },
    { type: "content_block_stop", index },
  ];
  if (asked.includes("[refuse-midway]"))
    return { events: [start(), ...words("Some of an answer "), ...end("refusal")] };
  if (asked.includes("[refuse]"))
    return { events: [start(), ...end("refusal", [iteration("message", model, 0)], "cyber")] };
  if (asked.includes("[refuse-billed]"))
    return { events: [start(), ...end("refusal", [iteration("message", model, 0)], "bio")] };
  if (asked.includes("[fallback-midway]"))
    return {
      events: [
        start(),
        ...words("The first part, "),
        ...handOver(2, "cyber"),
        ...words("then the rest.", 3),
        ...end("end_turn", [iteration("message", model), iteration("fallback_message", fallback)]),
      ],
    };
  if (asked.includes("[fallback]"))
    return {
      events: [
        start(fallback),
        ...handOver(0, "cyber"),
        ...words("Answered by the other model."),
        ...end("end_turn", [
          iteration("message", model, 0),
          iteration("fallback_message", fallback),
        ]),
      ],
    };
  if (asked.includes("[error-midway]"))
    return {
      events: [
        start(),
        ...words("Some of an answer "),
        { type: "error", error: { type: "overloaded_error", message: asked } },
      ],
    };
  if (asked.includes("[connection-lost]"))
    return { events: [start(), ...words("Some of an answer ")] };
  // Only a first attempt is cut off, so continuing it can be tested.
  if (asked.includes("[cutoff]"))
    return { events: [start(), ...thinking, ...words("The first half, "), ...end("max_tokens")] };
  if (body.messages.length > 1 && body.messages.at(-2)?.role === "assistant") {
    const before = textOf(body.messages.at(-2)?.content ?? "");
    if (before.endsWith("The first half, "))
      return { events: [start(), ...words("and the second half."), ...end("end_turn")] };
  }
  // Which model wrote it, where several are asked the same thing; "[sonnet:slow]" takes its time.
  const text = asked.includes("[who]")
    ? `This is ${model}, after ${body.messages.length} messages.`
    : `Claude read ${body.messages.length} messages. You asked: ${asked}`;
  return {
    events: [start(), ...thinking, ...words(text), ...end("end_turn")],
    gapMs: said(asked, model, "slow") ? 400 : 5,
  };
}

/** "[opus:slow]" in the question is addressed to the model whose id has "opus" in it. */
function said(asked: string, model: string, what: string): boolean {
  const m = asked.match(new RegExp(`\\[(\\w+):${what}\\]`, "g")) ?? [];
  return m.some((tag) => model.includes(tag.slice(1, tag.indexOf(":"))));
}

function validate(b: Body): string | null {
  if (!MODELS.has(b.model)) return "unknown model";
  if (!Number.isInteger(b.max_tokens) || b.max_tokens < 1) return "max_tokens is required";
  if (b.messages[0]?.role !== "user") return "the first message must be from the user";
  if (b.messages.at(-1)?.role !== "user") return "this model does not support prefill";
  if (b.messages.some((m) => !textOf(m.content).trim())) return "text must not be empty";
  if ("temperature" in b || "top_p" in b || "top_k" in b) return "sampling is not supported";
  if (b.fallbacks && b.model.includes("haiku")) return "fallbacks are not supported on this model";
  return null;
}

function usage(output: number) {
  return {
    input_tokens: INPUT_TOKENS,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: output,
  };
}

function iteration(type: string, model: string, output = OUTPUT_TOKENS) {
  return { type, model, ...usage(output) };
}

function textOf(content: string | Block[]): string {
  return typeof content === "string" ? content : content.map((b) => b.text ?? "").join("");
}

function failure(status: number, type: string, message = type): Response {
  return Response.json(
    { type: "error", error: { type, message }, request_id: "req_fake" },
    // The real API sends this too when a retry can't help; here it keeps tests quick.
    { status, headers: { "x-should-retry": "false" } },
  );
}

function sse(
  { events, hang, gapMs = 0 }: { events: Event[]; hang?: boolean; gapMs?: number },
  signal: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const e of events) {
        if (signal.aborted) return;
        if (gapMs) await new Promise((r) => setTimeout(r, gapMs));
        controller.enqueue(encoder.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
      }
      if (!hang) controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}
