import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Signed, testServices } from "@/test/harness";
import { Home } from "./home";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

it("starts with three examples on a new account", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  expect(
    await screen.findByRole("header", {
      name: "Ask several AI models once. Keep the best answer.",
    }),
  ).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /pricing|local-first|SQL/ })).toHaveLength(3);
  services.app.workspace.close();
});

it("sends from Home into a new thread, which then waits to send while offline", async () => {
  const services = await testServices();
  await render(
    <Signed services={services}>
      <Home />
    </Signed>,
  );
  await fireEvent.changeText(
    await screen.findByLabelText("Ask anything"),
    "What is a tariff model?",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(router.push).toHaveBeenCalled(), { timeout: 4000 });
  await screen.findByRole("button", { name: /What is a tariff model\?, Waiting to send/ });
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/thread/[id]",
    params: { id: expect.any(String) },
  });
  services.app.workspace.close();
});
