import { fireEvent, render, screen } from "@testing-library/react-native";
import { Signed, testServices } from "@/test/harness";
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
