import { AccountApi, Actions, StreamRegistry, Timings, Workspace } from "@prism/client";
import { AnsweringProvider, WorkspaceProvider } from "@prism/client/react";
import { createLogger } from "@prism/observability";
import { SyncClient } from "@prism/sync";
import type { ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { type Services, ServicesProvider } from "@/app-context";
import type { PhoneSession } from "@/auth/session";
import { PermissionSheet } from "@/components/permission-sheet";
import { openAccountDb } from "@/data/account-db";
import type { App } from "@/data/boot";
import { fakeSqlite } from "@/data/fake-sqlite";
import { alwaysLeader, noTabs } from "@/data/single-process";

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

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export function Signed(props: { services: Services; children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <WorkspaceProvider workspace={props.services.app.workspace}>
        <ServicesProvider services={props.services}>
          <AnsweringProvider
            actions={props.services.actions}
            renderRequest={(r) => <PermissionSheet key={r.company.id} request={r} />}
          >
            {props.children}
          </AnsweringProvider>
        </ServicesProvider>
      </WorkspaceProvider>
    </SafeAreaProvider>
  );
}
