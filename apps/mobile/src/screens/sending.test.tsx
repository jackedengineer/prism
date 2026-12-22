import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { Services } from "@/app-context";
import { answer, Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());

beforeEach(() => jest.clearAllMocks());

/** Makes every read of the database wait, as it does behind other work. Returns the release. */
function holdReads(services: Services): () => void {
  const { store } = services.app.workspace;
  const read = store.read.bind(store);
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  jest.spyOn(store, "read").mockImplementation((async (fn: Parameters<typeof read>[0]) => {
    await held;
    return read(fn);
  }) as typeof store.read);
  return release;
}

describe("a message you send", () => {
  it("is on the page of a new thread before that thread has been read back", async () => {
    const services = await testServices();
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await fireEvent.changeText(await screen.findByLabelText("Ask anything"), "Hello there");
    const release = holdReads(services);
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByLabelText("You: Hello there")).toBeTruthy();
    // Nothing has been read: what only the thread's own read can say is not there yet.
    expect(screen.queryByText("Waiting to send")).toBeNull();
    release();
    await waitFor(() => expect(screen.queryAllByText("Waiting to send")).not.toHaveLength(0));
    expect(screen.getAllByLabelText("You: Hello there")).toHaveLength(1);
    services.app.workspace.close();
  });

  it("stays the same bubble when the thread's read catches up, so its rise is not cut short", async () => {
    const services = await testServices();
    const id = await services.actions.startThread("Which index?", "sim/echo");
    await answer(services, "Use the one on lower(email).");
    await render(
      <Signed services={services}>
        <Chat initialThreadId={id} />
      </Signed>,
    );
    await screen.findByText("Use the one on lower(email).");
    await fireEvent.changeText(screen.getByLabelText("Reply"), "And if it is unique?");
    const release = holdReads(services);
    // A bubble reports itself shown once, when it is first drawn.
    const drawn = jest.spyOn(services.timings, "shown");
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    const sent = await screen.findByLabelText("You: And if it is unique?");
    expect(screen.queryByText("Waiting to send")).toBeNull();
    expect(drawn).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.queryAllByText("Waiting to send")).not.toHaveLength(0));
    expect(screen.getByLabelText("You: And if it is unique?")).toBe(sent);
    expect(drawn).toHaveBeenCalledTimes(1);
    services.app.workspace.close();
  });
});
