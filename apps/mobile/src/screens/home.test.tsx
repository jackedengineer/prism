import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());

it("starts with a greeting, three examples, and who is answering", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Chat />
    </Signed>,
  );
  expect(
    await screen.findByRole("header", { name: "What do you want to figure out?" }),
  ).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /pricing|local-first|SQL/ })).toHaveLength(3);
  expect(screen.getByText("AI answers can be wrong. Check what matters.")).toBeTruthy();
  services.app.workspace.close();
});

it("sends from Home and stays on the page, which becomes the thread, waiting to send while offline", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Chat />
    </Signed>,
  );
  await fireEvent.changeText(
    await screen.findByLabelText("Ask anything"),
    "What is a tariff model?",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  // The message appears where you are: nothing is pushed on top of the page.
  expect(
    await screen.findByLabelText("You: What is a tariff model?", {}, { timeout: 4000 }),
  ).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
  expect(screen.queryByRole("header", { name: "What do you want to figure out?" })).toBeNull();
  // The tray says what is happening, and can stop it.
  expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  services.app.workspace.close();
});

it("lists a thread that is waiting to send, with that said", async () => {
  const services = await testServices();
  await services.actions.startThread("What is a tariff model?", "sim/echo");
  await render(
    <Signed services={services}>
      <Chat />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Threads" }));
  await screen.findByRole("button", { name: /What is a tariff model\?, Waiting to send/ });
  services.app.workspace.close();
});

it("starts a thread from an example", async () => {
  const services = await testServices();
  const start = jest.spyOn(services.actions, "startThread");
  await render(
    <Signed services={services}>
      <Chat />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: /pricing/ }));
  await waitFor(() =>
    expect(start).toHaveBeenCalledWith(expect.stringMatching(/pricing/), "sim/echo"),
  );
  expect(await screen.findByLabelText(/^You: Compare usage-based/)).toBeTruthy();
  services.app.workspace.close();
});
