import { fireEvent, render, screen } from "@testing-library/react-native";
import { Signed, testServices } from "@/test/harness";
import { Thread } from "./thread";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

it("shows your message at once, and its answer waiting for the message to send", async () => {
  const services = await testServices();
  const id = await services.actions.startThread("Is the index on lower(email) used?", "sim/echo");
  await render(
    <Signed services={services}>
      <Thread threadId={id} />
    </Signed>,
  );
  expect(await screen.findByLabelText("You: Is the index on lower(email) used?")).toBeTruthy();
  expect(screen.getByRole("header", { name: "Is the index on lower(email) used?" })).toBeTruthy();
  expect(screen.getByText("Waiting to send")).toBeTruthy();
  expect(screen.getByText("Starts when your message is sent")).toBeTruthy();
  services.app.workspace.close();
});

it("offers Stop instead of Send while an answer is coming", async () => {
  const services = await testServices();
  const id = await services.actions.startThread("Stop me", "sim/echo");
  const stop = jest.spyOn(services.actions, "stop");
  await render(
    <Signed services={services}>
      <Thread threadId={id} />
    </Signed>,
  );
  const stopButton = await screen.findByRole("button", { name: "Stop" });
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  await fireEvent.press(stopButton);
  expect(stop).toHaveBeenCalledWith(expect.any(String));
  services.app.workspace.close();
});

it("says so when the thread doesn't exist", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Thread threadId="0190f0f0-0000-7000-8000-00000000dead" />
    </Signed>,
  );
  expect(await screen.findByText("This thread doesn't exist, or it was deleted.")).toBeTruthy();
  services.app.workspace.close();
});
