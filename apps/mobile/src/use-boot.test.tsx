import { act, renderHook, waitFor } from "@testing-library/react-native";
import { PhoneSession, type SecretStore } from "@/auth/session";
import { removeAccountDb } from "@/data/account-db";
import { boot } from "@/data/boot";
import { reporter } from "@/observability";
import { account, testServices } from "@/test/harness";
import { useBoot } from "./use-boot";

jest.mock("@/data/boot", () => ({ boot: jest.fn() }));
jest.mock("@/observability", () => ({ reporter: { capture: jest.fn() } }));
jest.mock("@/data/expo-files", () => ({ expoFiles: {} }));
jest.mock("@/data/account-db", () => ({
  ...jest.requireActual("@/data/account-db"),
  removeAccountDb: jest.fn(async () => {}),
}));

function phone() {
  const data = new Map([
    ["prism.refresh", "a-refresh-token-long-enough"],
    ["prism.account", JSON.stringify(account)],
  ]);
  const secrets: SecretStore = {
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    remove: async (k) => void data.delete(k),
  };
  const start = () =>
    new PhoneSession({
      apiUrl: "https://api.test",
      webUrl: "https://web.test",
      redirect: "prism://auth",
      platform: "android",
      secrets,
      browser: async () => ({ type: "cancel" }),
      fetchImpl: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
    });
  return { data, start };
}

it("signs out even when the phone won't delete the threads, and deletes them next time", async () => {
  const { app } = await testServices();
  const wipe = jest.fn(() => Promise.reject(new Error("database is open")));
  // The file stays open until the app is closed, so trying again at once fails too.
  jest.mocked(removeAccountDb).mockRejectedValueOnce(new Error("database is open"));
  jest.mocked(boot).mockResolvedValue({ ...app, db: { ...app.db, wipe } });
  const { data, start } = phone();

  const session = start();
  const first = await renderHook(() => useBoot(session));
  await waitFor(() => expect(first.result.current.status).toBe("ready"));
  await act(() => session.signOut());
  await waitFor(() => expect(first.result.current.status).toBe("signedOut"));
  expect(wipe).toHaveBeenCalledTimes(1);
  expect(reporter.capture).toHaveBeenCalledWith(expect.any(Error), { event: "mobile.wipe_failed" });
  // Nothing that identifies the session is left, only the reminder.
  expect([...data.keys()]).toEqual(["prism.erase"]);
  await first.unmount();

  jest.mocked(removeAccountDb).mockClear();
  const next = start(); // the app starts again
  const second = await renderHook(() => useBoot(next));
  await waitFor(() => expect(second.result.current.status).toBe("signedOut"));
  expect(removeAccountDb).toHaveBeenCalledWith(account.userId, expect.anything());
  expect(data.size).toBe(0);
});
