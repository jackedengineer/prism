import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Signed, testServices } from "@/test/harness";
import { Home } from "./home";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const REAL = ["anthropic/claude-opus-5-6", "anthropic/claude-haiku-5-5"];

/** Waiting changes other than the draft, which is saved while typing. */
async function changes(services: Awaited<ReturnType<typeof testServices>>) {
  const ops = await services.app.workspace.store.pending();
  return ops.filter((op) => !op.type.startsWith("draft.")).map((op) => op.type);
}

async function typeAndSend(text: string) {
  await fireEvent.changeText(await screen.findByLabelText("Ask anything"), text);
  await screen.findByRole("button", { name: /^Model: Claude/ });
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
}

beforeEach(() => jest.mocked(router.push).mockClear());

it("asks before the first message to an AI company, and sends it only after a yes", async () => {
  const services = await testServices({}, REAL);
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  await typeAndSend("What is a tariff model?");
  expect(
    await screen.findByRole("header", { name: "Send your messages to Anthropic?" }),
  ).toBeTruthy();
  expect(screen.getByText(/Your question and the rest of its thread/)).toBeTruthy();
  expect(await changes(services)).toEqual([]);

  await fireEvent.press(screen.getByRole("button", { name: "Allow Anthropic" }));
  await waitFor(() => expect(router.push).toHaveBeenCalled(), { timeout: 4000 });
  // The yes goes first, so the server has it before the question.
  expect(await changes(services)).toEqual([
    "setting.set",
    "thread.create",
    "message.append",
    "run.start",
  ]);
  services.app.workspace.close();
});

it("sends nothing after a no, and keeps the text", async () => {
  const services = await testServices({}, REAL);
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  await typeAndSend("Keep me");
  await fireEvent.press(await screen.findByRole("button", { name: "Not now" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Allow Anthropic" })).toBeNull());
  expect(screen.getByLabelText("Ask anything").props.value).toBe("Keep me");
  expect(await changes(services)).toEqual([]);
  expect(router.push).not.toHaveBeenCalled();
  services.app.workspace.close();
});

it("chooses a model for the next message, and can stop sending to a company", async () => {
  const services = await testServices({}, REAL);
  await services.actions.allowCompany("anthropic");
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Model: Claude Opus 5.6" }));
  await fireEvent.press(await screen.findByRole("radio", { name: /^Claude Haiku 5.5, .*under/ }));
  await fireEvent.press(await screen.findByRole("button", { name: "Model: Claude Haiku 5.5" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Stop sending to Anthropic" }));
  await waitFor(async () => {
    const ops = await services.app.workspace.store.pending();
    expect(ops.at(-1)).toMatchObject({ key: "consent.anthropic", value: "" });
  });
  services.app.workspace.close();
});

it("waits for the server's list on a new account, instead of asking about a model it may not have", async () => {
  const services = await testServices({}, null);
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  await fireEvent.changeText(await screen.findByLabelText("Ask anything"), "Right after sign-in");
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  // The connection opens a moment later, and this server has only the simulated model.
  await new Promise((r) => setTimeout(r, 100));
  expect(screen.queryByRole("button", { name: "Allow Anthropic" })).toBeNull();
  await services.app.workspace.store.setModels(["sim/echo"]);
  await services.actions.saveDraft(null, "wakes the screens"); // any change re-reads them
  await waitFor(() => expect(router.push).toHaveBeenCalled(), { timeout: 4000 });
  expect(await changes(services)).toEqual(["thread.create", "message.append", "run.start"]);
  services.app.workspace.close();
});
