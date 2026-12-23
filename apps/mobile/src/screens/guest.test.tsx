import { carry } from "@prism/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import { guestServices } from "@/data/guest-services";
import { Guest, Signed, testServices } from "@/test/harness";
import { Chat } from "./chat";
import { Settings } from "./settings";

jest.mock("expo-router", () => require("@/test/router-mock").routerMock());
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({})) }));

beforeEach(() => {
  carry.take();
});

async function guest(signIn: () => Promise<boolean> = async () => false) {
  const services = await guestServices();
  await render(
    <Guest services={services} signIn={signIn}>
      <Chat />
    </Guest>,
  );
  await screen.findByRole("header", { name: "What do you want to figure out?" });
  return services;
}

describe("someone who isn't signed in", () => {
  it("opens on the chat interface, with a small way to sign in at the top", async () => {
    await guest();
    expect(screen.getByLabelText("Ask anything")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /pricing|local-first|SQL/ })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
    // Nothing of an account's: no settings of one, and nothing is being asked yet.
    expect(screen.queryByRole("button", { name: "Account and settings" })).toBeNull();
    expect(screen.queryByText("Continue with Google")).toBeNull();
  });

  it("is told what an account is for when they reach for Sign in, with the terms beside the button", async () => {
    await guest();
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("header", { name: "Sign in to Prism" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeTruthy();
    expect(screen.getByText(/you are 18 or over and accept the Terms/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Privacy policy" }));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://prism-staging.jacked.dev/privacy",
    );
  });

  it("is asked to sign in when they send, and their words stay in the box", async () => {
    const signIn = jest.fn(async () => true);
    const services = await guest(signIn);
    const start = jest.spyOn(services.actions, "startThread");
    await fireEvent.changeText(screen.getByLabelText("Ask anything"), "What is a tariff model?");
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    expect(
      await screen.findByRole("header", { name: "Sign in to send your message" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Ask anything").props.value).toBe("What is a tariff model?");
    expect(start).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
    // The words go with them, to be sent on arrival.
    expect(carry.take()).toEqual({ text: "What is a tariff model?", send: true });
  });

  it("can say not now: the sheet closes and nothing is sent later by itself", async () => {
    const signIn = jest.fn(async () => true);
    await guest(signIn);
    await fireEvent.changeText(screen.getByLabelText("Ask anything"), "Keep me");
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Not now" }));
    expect(screen.queryByText("Continue with Google")).toBeNull();
    expect(signIn).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Ask anything").props.value).toBe("Keep me");
    expect(carry.take()).toEqual({ text: "Keep me", send: false });
  });

  it("is told when signing in didn't work, and can try again", async () => {
    const signIn = jest.fn(() => Promise.reject(new TypeError("Network request failed")));
    await guest(signIn);
    await fireEvent.changeText(screen.getByLabelText("Ask anything"), "Hello");
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText(/^That didn’t work\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    // Nothing would be sent by a sign-in made some other way later.
    expect(carry.take()).toEqual({ text: "Hello", send: false });
  });

  it("stays where they are when they close Google's page without signing in", async () => {
    await guest(async () => false);
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Continue with Google" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled(),
    );
    expect(screen.queryByText(/That didn’t work/)).toBeNull();
  });

  it("gets an example's words in the box, and is asked to sign in to send them", async () => {
    await guest();
    await fireEvent.press(screen.getByRole("button", { name: /pricing/ }));
    expect(
      await screen.findByRole("header", { name: "Sign in to send your message" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByLabelText("Ask anything").props.value).toMatch(/^Compare usage-based/),
    );
  });

  it("is asked to sign in to choose a model", async () => {
    await guest();
    await fireEvent.press(screen.getByRole("button", { name: /^Model: / }));
    expect(await screen.findByRole("header", { name: "Sign in to choose a model" })).toBeTruthy();
  });

  it("finds no threads, and the way to sign in, in the threads sheet", async () => {
    await guest();
    await fireEvent.press(screen.getByRole("button", { name: "Threads" }));
    expect(await screen.findByText(/Sign in to keep your threads/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Sign in to Prism" }));
    expect(await screen.findByRole("header", { name: "Sign in to Prism" })).toBeTruthy();
  });

  it("is told once that they signed out, or that their account is gone", async () => {
    const services = await guestServices();
    const { rerender } = await render(
      <Guest services={services} note="signedOut">
        <Chat />
      </Guest>,
    );
    expect(await screen.findByText(/^You’re signed out\./)).toBeTruthy();
    await rerender(
      <Guest services={services} note="deleted">
        <Chat />
      </Guest>,
    );
    expect(await screen.findByText(/^Your account is deleted\./)).toBeTruthy();
  });

  it("finds help and the policies in Settings, and nothing that needs an account", async () => {
    const services = await guestServices();
    await render(
      <Guest services={services}>
        <Settings />
      </Guest>,
    );
    expect(await screen.findByRole("link", { name: "Privacy policy" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Write to us/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
    for (const name of ["Sign out", "Delete account"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByText("Today’s usage")).toBeNull();
  });
});

describe("arriving signed in", () => {
  it("sends what was being sent when sign-in was asked for", async () => {
    carry.keep("What is a tariff model?");
    carry.thenSend(true);
    const services = await testServices();
    const start = jest.spyOn(services.actions, "startThread");
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await waitFor(() => expect(start).toHaveBeenCalledWith("What is a tariff model?", "sim/echo"));
    expect(await screen.findByLabelText("You: What is a tariff model?")).toBeTruthy();
    expect(carry.take()).toBeNull();
    services.app.workspace.close();
  });

  it("puts what was only typed back in the box, unsent", async () => {
    carry.keep("Half a thought");
    const services = await testServices();
    const start = jest.spyOn(services.actions, "startThread");
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Ask anything").props.value).toBe("Half a thought"),
    );
    expect(start).not.toHaveBeenCalled();
    services.app.workspace.close();
  });

  it("has the way to the account and Settings at the top of Home", async () => {
    const { router } = jest.requireMock("expo-router");
    const services = await testServices();
    await render(
      <Signed services={services}>
        <Chat />
      </Signed>,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Account and settings" }));
    expect(router.push).toHaveBeenCalledWith("/settings");
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    services.app.workspace.close();
  });
});
