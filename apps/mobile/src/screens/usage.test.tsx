import type { AccountApi } from "@prism/client";
import type { Allowance } from "@prism/protocol";
import { render, screen, waitFor } from "@testing-library/react-native";
import { Answer } from "@/components/answer";
import { answer, Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";
import { Settings } from "./settings";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({})) }));

const DAY = 24 * 60 * 60 * 1000;
const midnightUtc = () => Math.ceil(Date.now() / DAY) * DAY;
const resetTime = () =>
  new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(midnightUtc());

/** An account whose server says this much of today's allowance is used. */
function spent(micros: number | "unreachable") {
  const allowance = jest.fn(
    async (): Promise<Allowance> =>
      micros === "unreachable"
        ? Promise.reject(new TypeError("Network request failed"))
        : { spentMicros: micros, limitMicros: 1_000_000, resetsAt: midnightUtc() },
  );
  const account = {
    allowance,
    info: async () => ({ provider: "google", email: "sam@example.com" }),
  } as unknown as AccountApi;
  return { account, allowance };
}
/** Everything on screen that shows or says a dollar sign. */
const dollars = () => [...screen.queryAllByText(/\$/), ...screen.queryAllByLabelText(/\$/)];

describe("today's usage in Settings", () => {
  it("is a bar and a share of the day, with when it starts again, and no amount of money", async () => {
    const services = await testServices({ account: spent(420_000).account });
    await render(
      <Signed services={services}>
        <Settings />
      </Signed>,
    );
    expect(await screen.findByText("42% used")).toBeTruthy();
    expect(screen.getByText("Today’s usage")).toBeTruthy();
    expect(screen.getByText(`Resets at ${resetTime()}.`)).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Today’s usage" });
    expect(bar.props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 42,
      text: `42% used. Resets at ${resetTime()}.`,
    });
    expect(dollars()).toHaveLength(0);
    services.app.workspace.close();
  });

  it("says when it is used up, and when to come back", async () => {
    const services = await testServices({ account: spent(1_000_000).account });
    await render(
      <Signed services={services}>
        <Settings />
      </Signed>,
    );
    expect(await screen.findByText("100% used")).toBeTruthy();
    expect(screen.getByText(`You can ask again at ${resetTime()}.`)).toBeTruthy();
    services.app.workspace.close();
  });

  it("says so when it can't be read, and draws no bar", async () => {
    const services = await testServices({ account: spent("unreachable").account });
    await render(
      <Signed services={services}>
        <Settings />
      </Signed>,
    );
    expect(await screen.findByText("Connect to see what you’ve used today.")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    services.app.workspace.close();
  });
});

describe("by the message box", () => {
  it("says nothing until most of the day's allowance is used", async () => {
    const { account, allowance } = spent(500_000);
    const services = await testServices({ account });
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await screen.findByRole("header", { name: "What do you want to figure out?" });
    await waitFor(() => expect(allowance).toHaveBeenCalled());
    expect(screen.queryByText(/allowance/)).toBeNull();
    services.app.workspace.close();
  });

  it("says what is left from four fifths used", async () => {
    const services = await testServices({ account: spent(850_000).account });
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    expect(await screen.findByText("15% of today’s allowance left.")).toBeTruthy();
    services.app.workspace.close();
  });

  it("says it is used up and when to come back, and the box still takes what is typed", async () => {
    const services = await testServices({ account: spent(1_000_000).account });
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    expect(
      await screen.findByText(
        `You’ve used today’s allowance. You can ask again at ${resetTime()}.`,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Ask anything").props.editable).toBe(true);
    expect(dollars()).toHaveLength(0);
    services.app.workspace.close();
  });

  it("is read again when an answer ends", async () => {
    const { account, allowance } = spent(100_000);
    const services = await testServices({ account });
    const id = await services.actions.startThread("What does this leave?", "sim/echo");
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await screen.findByRole("button", { name: "Stop" });
    const before = allowance.mock.calls.length;
    await answer(services, "An answer.");
    await screen.findByRole("button", { name: "Answer actions" });
    await waitFor(() => expect(allowance.mock.calls.length).toBeGreaterThan(before));
    services.app.workspace.close();
  });
});

it("an answer's receipt names the model that wrote it, and no amount of money", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Answer
        answer={{
          runId: "0190f0f0-0000-7000-8000-0000000000b1",
          promptMessageId: "0190f0f0-0000-7000-8000-0000000000b2",
          answerMessageId: "0190f0f0-0000-7000-8000-0000000000b3",
          modelId: "anthropic/claude-haiku-5-5",
          status: "done",
          usage: { inputTokens: 1200, outputTokens: 900, costMicros: 12_300 },
          error: null,
          sent: true,
          beside: false,
        }}
        saved={[{ type: "text", text: "A tariff is a tax on imports." }]}
        question="What is a tariff?"
        isLatest
        selected={false}
        onPick={() => {}}
        onRetry={() => {}}
        onContinue={() => {}}
      />
    </Signed>,
  );
  expect(await screen.findByText("Claude Haiku 5.5")).toBeTruthy();
  expect(dollars()).toHaveLength(0);
  services.app.workspace.close();
});
