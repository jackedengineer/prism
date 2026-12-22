import { STALE_WAITING_MS, threadView } from "@prism/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Signed, testServices } from "@/test/harness";
import { StaleWaiting } from "./stale-waiting";

/** A first message that has not been sent, as the thread shows it `ago` ms after writing it. */
async function waiting(ago: number) {
  const services = await testServices();
  const id = await services.actions.startThread("Is this still what I want to ask?", "sim/echo");
  const view = await threadView(services.app.workspace.store, id);
  const first = view?.path[0];
  if (!first?.waitingSince) throw new Error("expected a waiting message");
  const onThreadGone = jest.fn();
  await render(
    <Signed services={services}>
      <StaleWaiting
        threadId={id}
        message={{ ...first, waitingSince: first.waitingSince - ago }}
        onThreadGone={onThreadGone}
      />
    </Signed>,
  );
  return { services, id, onThreadGone };
}

it("says nothing about a message that has only just been written", async () => {
  const { services } = await waiting(60_000);
  expect(screen.queryByText(/Still want to send this\?/)).toBeNull();
  services.app.workspace.close();
});

it("asks about a message that has waited ten minutes, and can keep waiting", async () => {
  const { services } = await waiting(STALE_WAITING_MS + 1000);
  expect(
    screen.getByText(/Still want to send this\? It will go when you're back online/),
  ).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Keep waiting" }));
  expect(screen.queryByText(/Still want to send this\?/)).toBeNull();
  expect(await services.app.workspace.store.pending()).not.toHaveLength(0);
  services.app.workspace.close();
});

it("takes the message back on Don't send, and says the unsent thread is gone", async () => {
  const { services, id, onThreadGone } = await waiting(STALE_WAITING_MS + 1000);
  await fireEvent.press(screen.getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(onThreadGone).toHaveBeenCalledTimes(1));
  expect(await threadView(services.app.workspace.store, id)).toBeNull();
  services.app.workspace.close();
});
