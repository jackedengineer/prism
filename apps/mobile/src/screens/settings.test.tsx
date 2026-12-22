import type { AccountApi } from "@prism/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";
import { Signed, testServices } from "@/test/harness";
import { Settings } from "./settings";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({})) }));

const signedIn = { info: async () => ({ provider: "google", email: "a@example.com" }) };

it("says who is signed in, and links to help, the privacy policy and the terms", async () => {
  const mail = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  const services = await testServices({ account: signedIn as unknown as AccountApi });
  await render(
    <Signed services={services}>
      <Settings />
    </Signed>,
  );
  expect(await screen.findByText("Signed in as a@example.com")).toBeTruthy();
  await fireEvent.press(screen.getByRole("link", { name: "Privacy policy" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
    "https://prism-staging.jacked.dev/privacy",
  );
  await fireEvent.press(screen.getByRole("link", { name: /Write to us/ }));
  expect(mail).toHaveBeenCalledWith("mailto:trainwithchirag@gmail.com");
  services.app.workspace.close();
});

it("deletes the account only after a second, clear yes, and says so when it couldn't", async () => {
  const deleteAccount = jest.fn(() => Promise.reject(new Error("offline")));
  const services = await testServices({ deleteAccount });
  await render(
    <Signed services={services}>
      <Settings />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Delete account" }));
  await fireEvent.press(screen.getByRole("button", { name: "Keep my account" }));
  expect(screen.queryByText("Delete your account?")).toBeNull();
  expect(deleteAccount).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
  await fireEvent.press(screen.getByRole("button", { name: "Delete for good" }));
  expect(deleteAccount).toHaveBeenCalledTimes(1);
  expect(await screen.findByText(/Your account wasn’t deleted/)).toBeTruthy();
  services.app.workspace.close();
});

it("signs out at once when everything is sent, and warns when something isn't", async () => {
  const signOut = jest.fn(async () => {});
  const services = await testServices({ signOut });
  const { unmount } = await render(
    <Signed services={services}>
      <Settings />
    </Signed>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Sign out" }));
  expect(signOut).toHaveBeenCalledTimes(1);
  await unmount();

  await services.actions.startThread("Not sent yet", "sim/echo");
  await render(
    <Signed services={services}>
      <Settings />
    </Signed>,
  );
  await waitFor(async () => {
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("button", { name: "Stay signed in" })).toBeTruthy();
  });
  expect(signOut).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "Sign out anyway" }));
  expect(signOut).toHaveBeenCalledTimes(2);
  services.app.workspace.close();
});

it("takes back permission for an AI company", async () => {
  const services = await testServices({}, ["anthropic/claude-opus-5-6"]);
  await services.actions.allowCompany("anthropic");
  await render(
    <Signed services={services}>
      <Settings />
    </Signed>,
  );
  await fireEvent.press(
    await screen.findByRole("button", { name: "Stop sending to Anthropic" }, { timeout: 4000 }),
  );
  expect(
    await screen.findByText("Not allowed. Prism asks you before anything is sent."),
  ).toBeTruthy();
  services.app.workspace.close();
});
