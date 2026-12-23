import { AccountApi, Actions, StreamRegistry, Timings, Workspace } from "@prism/client";
import { AnsweringProvider, WorkspaceProvider } from "@prism/client/react";
import { createLogger } from "@prism/observability";
import type { Change, RunStatus } from "@prism/protocol";
import { SyncClient } from "@prism/sync";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { type Services, ServicesProvider } from "@/app-context";
import type { PhoneSession } from "@/auth/session";
import { AllowanceProvider } from "@/components/allowance";
import { PermissionSheet } from "@/components/permission-sheet";
import { openAccountDb } from "@/data/account-db";
import type { App } from "@/data/boot";
import { fakeSqlite } from "@/data/fake-sqlite";
import { alwaysLeader, noTabs } from "@/data/single-process";
import { GuestProvider, type Guest as GuestState } from "@/guest";

export const account = {
  userId: "0190f0f0-0000-7000-8000-000000000001",
  deviceId: "0190f0f0-0000-7000-8000-0000000000d1",
  workspaceId: "0190f0f0-0000-7000-8000-0000000000a1",
};

/**
 * A signed-in phone with the real workspace and actions on an in-memory database, and no
 * server: the socket never opens, so everything stays waiting to send. `models` is what the
 * server said it can answer with the last time this phone was online; null if it never has.
 */
export async function testServices(
  overrides: Partial<Services> = {},
  models: readonly string[] | null = ["sim/echo"],
): Promise<Services> {
  const log = createLogger({ service: "test", sink: { write() {} } });
  const db = await openAccountDb(account, {
    open: async () => fakeSqlite(),
    remove: async () => {},
  });
  const workspace = await Workspace.open({
    db,
    roles: alwaysLeader,
    bus: noTabs,
    log,
    makeClient: (store) =>
      new SyncClient({
        store,
        transport: () => ({ send() {}, close() {} }),
        fetchSnapshot: () => new Promise(() => {}),
      }),
  });
  if (models) await workspace.store.setModels(models);
  const app: App = { workspace, account, session: {} as PhoneSession, db, log };
  return {
    app,
    actions: new Actions(workspace, account.deviceId),
    streams: new StreamRegistry({
      url: (id) => `https://test/v1/runs/${id}/events`,
      getToken: async () => "t",
    }),
    timings: new Timings(() => {}),
    account: new AccountApi({
      url: "https://test",
      getToken: async () => "t",
      fetchImpl: () => Promise.reject(new TypeError("offline")),
    }),
    signOut: async () => {},
    deleteAccount: async () => {},
    ...overrides,
  };
}

/**
 * Does what the server would: confirms everything waiting to send, then writes the answer to
 * the latest question and ends it. The screens read again afterwards.
 */
export async function answer(
  services: Services,
  text: string,
  status: RunStatus = "done",
): Promise<void> {
  const run = await endRun(services, status, text);
  await run.save(text);
}

/**
 * The first half of that: the run ends, but its answer has not reached this phone's thread
 * yet (the two arrive separately). `save` writes the answer when the test is ready for it.
 */
export async function endRun(
  services: Services,
  status: RunStatus = "done",
  /** With `answer`, the message is written first, as the server does. */
  first?: string,
): Promise<{ save: (text: string) => Promise<void> }> {
  const { store } = services.app.workspace;
  const ops = (await store.pending()).filter((op) => !op.type.startsWith("draft."));
  const run = ops.findLast((op) => op.type === "run.start");
  if (run?.type !== "run.start") throw new Error("no question is waiting for an answer");
  let { lastSeq: seq } = await store.position();
  const at = Date.now();
  const fromServer = { opId: null, deviceId: null, at };
  const message = (text: string): Change => ({
    ...fromServer,
    seq: ++seq,
    op: {
      type: "message.append",
      message: {
        id: run.answerMessageId,
        threadId: run.threadId,
        parentId: run.promptMessageId,
        role: "assistant",
        parts: [{ type: "text", text }],
        runId: run.runId,
      },
    },
  });
  // The screens read again on the next change this device makes.
  const nudge = () => services.actions.saveDraft("0190f0f0-0000-7000-8000-00000000beef", `${seq}`);
  const changes: Change[] = ops.map((op) => ({
    seq: ++seq,
    opId: op.opId,
    deviceId: account.deviceId,
    at,
    op,
  }));
  if (first !== undefined) changes.push(message(first));
  changes.push({
    ...fromServer,
    seq: ++seq,
    op: { type: "run.update", runId: run.runId, threadId: run.threadId, status },
  });
  await store.applyConfirmed(changes);
  if (first === undefined) await nudge();
  return {
    save: async (text) => {
      if (first === undefined) await store.applyConfirmed([message(text)]);
      await nudge();
    },
  };
}

/** Does what the server would when the thread is deleted on another device. */
export async function deleteElsewhere(services: Services, threadId: string): Promise<void> {
  const { store } = services.app.workspace;
  const { lastSeq } = await store.position();
  const from = {
    opId: "0190f0f0-0000-7000-8000-0000000000f1",
    deviceId: "0190f0f0-0000-7000-8000-0000000000d2",
    at: Date.now(),
  };
  await store.applyConfirmed([
    { ...from, seq: lastSeq + 1, op: { ...from, type: "thread.delete", threadId } },
  ]);
  // The screens read again on the next change this device makes.
  await services.actions.saveDraft("0190f0f0-0000-7000-8000-00000000beef", `${lastSeq + 1}`);
}

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export function Signed(props: { services: Services; children: ReactNode }) {
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      <SafeAreaProvider initialMetrics={metrics}>
        <WorkspaceProvider workspace={props.services.app.workspace}>
          <ServicesProvider services={props.services}>
            <AnsweringProvider
              actions={props.services.actions}
              renderRequest={(r) => <PermissionSheet key={r.company.id} request={r} />}
            >
              <AllowanceProvider>{props.children}</AllowanceProvider>
            </AnsweringProvider>
          </ServicesProvider>
        </WorkspaceProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The app as it is before anyone signs in: `guestServices()`, and a sign-in that can be watched. */
export function Guest(props: {
  services: Services;
  signIn?: () => Promise<boolean>;
  note?: GuestState["note"];
  children: ReactNode;
}) {
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      <SafeAreaProvider initialMetrics={metrics}>
        <WorkspaceProvider workspace={props.services.app.workspace}>
          <ServicesProvider services={props.services}>
            <AnsweringProvider actions={props.services.actions} renderRequest={() => null}>
              <GuestProvider signIn={props.signIn ?? (async () => false)} note={props.note ?? null}>
                {props.children}
              </GuestProvider>
            </AnsweringProvider>
          </ServicesProvider>
        </WorkspaceProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
