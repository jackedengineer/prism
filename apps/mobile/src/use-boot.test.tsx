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
  // The app is still there for them, and says once that they are signed out.
  expect(first.result.current).toMatchObject({ status: "signedOut", note: "signedOut" });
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

describe("with nobody signed in", () => {
  /** A phone nobody has signed in on, whose sign-in page signs in as the test account. */
  function fresh() {
    let who: typeof account | null = null;
    let heard: (why: "signed_out") => void = () => {};
    const session = {
      unerased: async () => null,
      account: async () => who,
      signIn: jest.fn(async () => {
        who = account;
        return who;
      }),
      getToken: async () => "t",
      invalidate: () => {},
      erase: async (_userId: string, wipe: () => Promise<void>) => wipe(),
      onSignedOut: (fn: typeof heard) => {
        heard = fn;
        return () => {};
      },
    } as unknown as PhoneSession;
    const signOut = () => {
      who = null;
      heard("signed_out");
    };
    return Object.assign(session, { signOut });
  }

  it("opens the app over a workspace that holds nothing, and can't reach the server as anyone", async () => {
    jest.mocked(boot).mockClear();
    const session = fresh();
    const { result } = await renderHook(() => useBoot(session));
    await waitFor(() => expect(result.current.status).toBe("signedOut"));
    if (result.current.status !== "signedOut") throw new Error("not signed out");
    const { services, note } = result.current;
    expect(note).toBeNull();
    expect(await services.app.workspace.store.pending()).toEqual([]);
    // Writing goes nowhere (it is refused or dropped), and nothing can be asked of the server.
    await services.actions.startThread("Kept nowhere", "sim/echo").catch(() => {});
    expect(await services.app.workspace.store.pending()).toEqual([]);
    await expect(services.account.info()).rejects.toThrow("nobody is signed in");
    expect(boot).not.toHaveBeenCalled();
  });

  it("goes from those screens straight to the account's, with no empty screen between", async () => {
    const { app } = await testServices();
    jest.mocked(boot).mockResolvedValue(app);
    const session = fresh();
    const seen: string[] = [];
    const { result } = await renderHook(() => {
      const state = useBoot(session);
      seen.push(state.status);
      return state;
    });
    await waitFor(() => expect(result.current.status).toBe("signedOut"));
    if (result.current.status !== "signedOut") throw new Error("not signed out");
    const { signIn } = result.current;
    const from = seen.length;
    await act(async () => {
      expect(await signIn()).toBe(true);
    });
    expect(result.current.status).toBe("ready");
    // And back again, the same way: the account's screens stay up until the empty ones are ready.
    await act(async () => session.signOut());
    await waitFor(() => expect(result.current.status).toBe("signedOut"));
    expect(result.current).toMatchObject({ note: "signedOut" });
    expect(seen.slice(from)).not.toContain("loading");
  });

  it("stays where it is when the sign-in page is closed without signing in", async () => {
    const session = fresh();
    jest.mocked(session.signIn).mockResolvedValue(null);
    const { result } = await renderHook(() => useBoot(session));
    await waitFor(() => expect(result.current.status).toBe("signedOut"));
    if (result.current.status !== "signedOut") throw new Error("not signed out");
    const before = result.current;
    await act(async () => {
      expect(await before.signIn()).toBe(false);
    });
    expect(result.current).toBe(before);
  });
});
