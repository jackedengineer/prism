import { threadView } from "@prism/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Signed, testServices } from "@/test/harness";
import { ThreadOptions } from "./thread-options";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

async function openOptions() {
  const services = await testServices();
  const id = await services.actions.startThread("Which tariff?", "sim/echo");
  const read = async () => (await threadView(services.app.workspace.store, id))?.thread;
  const view = await threadView(services.app.workspace.store, id);
  if (!view) throw new Error("no thread");
  await render(
    <Signed services={services}>
      <ThreadOptions view={view} title="Which tariff?" />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Thread options" }));
  return { services, read };
}

it("renames and pins a thread", async () => {
  const { services, read } = await openOptions();
  await fireEvent.changeText(screen.getByLabelText("Name"), "  Tariffs ");
  await fireEvent.press(screen.getByRole("button", { name: "Save name" }));
  await waitFor(async () => expect((await read())?.title).toBe("Tariffs"));
  await fireEvent.press(screen.getByRole("button", { name: "Thread options" }));
  await fireEvent.press(screen.getByRole("button", { name: "Pin to the top" }));
  await waitFor(async () => expect((await read())?.pinned).toBeTruthy());
  services.app.workspace.close();
});

it("deletes a thread only after asking, then leaves it", async () => {
  const { services, read } = await openOptions();
  await fireEvent.press(screen.getByRole("button", { name: "Delete thread" }));
  expect(screen.getByText("Delete this thread?")).toBeTruthy();
  expect(await read()).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Delete thread" }));
  await waitFor(async () => expect(await read()).toBeFalsy());
  expect(router.back).toHaveBeenCalledTimes(1);
  services.app.workspace.close();
});
