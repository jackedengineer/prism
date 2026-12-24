import { fireEvent, render, screen } from "@testing-library/react-native";
import { answer, deleteElsewhere, Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());

it("shows your message at once, and says it is waiting to send under it and in the tray", async () => {
  const services = await testServices();
  const id = await services.actions.startThread("Is the index on lower(email) used?", "sim/echo");
  await render(
    <Signed services={services}>
      <Chat initialThreadId={id} />
    </Signed>,
  );
  expect(await screen.findByLabelText("You: Is the index on lower(email) used?")).toBeTruthy();
  expect(screen.getByRole("header", { name: "Is the index on lower(email) used?" })).toBeTruthy();
  expect(screen.getAllByText("Waiting to send")).toHaveLength(2);
  expect(screen.getByText("AI answers can be wrong. Check what matters.")).toBeTruthy();
  services.app.workspace.close();
});

it("offers Stop instead of Send while an answer is coming", async () => {
  const services = await testServices();
  const id = await services.actions.startThread("Stop me", "sim/echo");
  const stop = jest.spyOn(services.actions, "stop");
  await render(
    <Signed services={services}>
      <Chat initialThreadId={id} />
    </Signed>,
  );
  const stopButton = await screen.findByRole("button", { name: "Stop" });
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  await fireEvent.press(stopButton);
  expect(stop).toHaveBeenCalledWith(expect.any(String));
  services.app.workspace.close();
});

it("stops every answer still coming when the question went to several models", async () => {
  // Asked from the web, where several models can be chosen; the phone shows it and can stop it.
  const services = await testServices();
  const id = await services.actions.startThread("Stop us both", ["sim/echo", "sim/cutoff"]);
  const stop = jest.spyOn(services.actions, "stop");
  await render(
    <Signed services={services}>
      <Chat initialThreadId={id} />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Stop" }));
  expect(stop).toHaveBeenCalledTimes(1);
  expect(stop.mock.calls[0]).toHaveLength(2);
  expect(new Set(stop.mock.calls[0]).size).toBe(2);
  services.app.workspace.close();
});

it("says so when the thread doesn't exist, and offers the way Home", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Chat initialThreadId="0190f0f0-0000-7000-8000-00000000dead" />
    </Signed>,
  );
  expect(await screen.findByText("This thread doesn't exist, or it was deleted.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Go to Home" }));
  expect(
    await screen.findByRole("header", { name: "What do you want to figure out?" }),
  ).toBeTruthy();
  services.app.workspace.close();
});

describe("a thread deleted on another device while it is open", () => {
  it("closes what the tray had open and leaves a tray that can only lead away", async () => {
    const services = await testServices();
    const id = await services.actions.startThread("Which index?", "sim/echo");
    await answer(services, "Use the one on lower(email).");
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await screen.findByText("Use the one on lower(email).");
    const save = jest.spyOn(services.actions, "saveDraft");
    const reply = jest.spyOn(services.actions, "reply");
    const retry = jest.spyOn(services.actions, "retry");
    const logged = jest.spyOn(services.app.log, "error");
    // Something half typed, and a panel open, at the moment the thread goes.
    await fireEvent.changeText(screen.getByLabelText("Reply"), "half a thought");
    await fireEvent.press(screen.getByRole("button", { name: "Answer actions" }));
    expect(screen.getByRole("button", { name: "Try another model" })).toBeTruthy();

    await deleteElsewhere(services, id);
    expect(await screen.findByText("This thread doesn't exist, or it was deleted.")).toBeTruthy();
    save.mockClear();

    expect(screen.queryByRole("button", { name: "Try another model" })).toBeNull();
    // No message box, and Send is off. Threads is still the way out.
    expect(screen.queryByLabelText("Reply")).toBeNull();
    expect(screen.queryByTestId("message-box-rest")).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Threads" })).toBeEnabled();

    // Nothing is saved or sent for it: not what was typed a moment before, not later.
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await new Promise((r) => setTimeout(r, 1200));
    await fireEvent.press(screen.getByRole("button", { name: "Go to Home" }));
    expect(await screen.findByLabelText("Ask anything")).toBeTruthy();
    expect(screen.getByLabelText("Ask anything").props.value).toBe("");
    await new Promise((r) => setTimeout(r, 1200));
    expect(save.mock.calls.filter(([thread]) => thread === id)).toEqual([]);
    expect(reply).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
    services.app.workspace.close();
  }, 15_000);
});
