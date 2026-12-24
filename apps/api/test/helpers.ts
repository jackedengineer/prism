import { exports } from "cloudflare:workers";
import {
  type ClientOp,
  PROTOCOL_VERSION,
  type ServerMessage,
  type Snapshot,
} from "@prism/protocol";
import { uuidv7 } from "uuidv7";

export const BASE = "https://api.test";

export interface Session {
  token: string;
  userId: string;
  deviceId: string;
  workspaceId: string;
}

/** A signed-in device. Pass `workspaceId` and `userId` to add a second device to a workspace. */
export async function signIn(
  opts: { workspaceId?: string; userId?: string } = {},
): Promise<Session> {
  const res = await exports.default.fetch(`${BASE}/dev/token`, {
    method: "POST",
    body: JSON.stringify(opts),
  });
  if (!res.ok) throw new Error(`token: ${res.status}`);
  return (await res.json()) as Session;
}

/** A test device connected over the real socket route, recording every frame it receives. */
export class Device {
  readonly received: ServerMessage[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] =
    [];

  private constructor(
    readonly session: Session,
    readonly ws: WebSocket,
  ) {
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as ServerMessage;
      this.received.push(msg);
      this.waiters = this.waiters.filter((w) => {
        if (!w.pred(msg)) return true;
        w.resolve(msg);
        return false;
      });
    });
  }

  static async connect(session: Session): Promise<Device> {
    const res = await exports.default.fetch(`${BASE}/v1/workspaces/${session.workspaceId}/sync`, {
      headers: {
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": `prism.v1, prism.auth.${session.token}`,
      },
    });
    if (!res.webSocket) throw new Error(`upgrade failed: ${res.status}`);
    res.webSocket.accept();
    return new Device(session, res.webSocket);
  }

  send(msg: unknown): void {
    this.ws.send(JSON.stringify(msg));
  }

  async hello(lastSeq = 0, epoch = 1): Promise<void> {
    const done = this.next(
      (m) => (m.type === "changes" && m.caughtUp) || m.type === "reset" || m.type === "error",
      3000,
      this.received.length,
    );
    this.send({ type: "hello", protocol: PROTOCOL_VERSION, lastSeq, epoch });
    const reply = await done;
    // A device the server can't catch up loads a fresh copy and says hello again, as the app does.
    if (reply.type === "reset") {
      const snap = await this.snapshot();
      await this.hello(snap.seq, snap.epoch);
    }
  }

  async snapshot(): Promise<Snapshot> {
    const res = await exports.default.fetch(
      `${BASE}/v1/workspaces/${this.session.workspaceId}/snapshot`,
      {
        headers: { Authorization: `Bearer ${this.session.token}` },
      },
    );
    return res.json<Snapshot>();
  }

  /** Sends changes and resolves with the ack or reject for each, in order. */
  async push(...ops: ClientOp[]): Promise<ServerMessage[]> {
    const replies = ops.map((op) =>
      this.next((m) => (m.type === "ack" || m.type === "reject") && m.opId === op.opId),
    );
    this.send({ type: "push", ops });
    return Promise.all(replies);
  }

  /** Resolves with the first message matching `pred`, looking only at messages from index `from`. */
  next(pred: (m: ServerMessage) => boolean, timeoutMs = 3000, from = 0): Promise<ServerMessage> {
    const seen = this.received.slice(from).find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("timed out waiting for a message")), timeoutMs);
      this.waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(t);
          resolve(m);
        },
      });
    });
  }

  /** All changes received so far, in order. */
  changes() {
    return this.received.flatMap((m) => (m.type === "changes" ? m.changes : []));
  }

  close(): void {
    this.ws.close(1000, "done");
  }
}

// ---- change builders ----

const env = (deviceId: string) => ({ opId: uuidv7(), deviceId, at: Date.now() });

export const ops = {
  createThread: (deviceId: string, threadId = uuidv7()): ClientOp => ({
    ...env(deviceId),
    type: "thread.create",
    threadId,
    title: null,
  }),
  append: (
    deviceId: string,
    threadId: string,
    parentId: string | null,
    text = "Hello",
    id = uuidv7(),
  ): ClientOp => ({
    ...env(deviceId),
    type: "message.append",
    message: { id, threadId, parentId, role: "user", parts: [{ type: "text", text }] },
  }),
  startRun: (
    deviceId: string,
    threadId: string,
    promptMessageId: string,
    modelId = "sim/echo",
    runId = uuidv7(),
    beside = false,
  ): ClientOp => ({
    ...env(deviceId),
    type: "run.start",
    runId,
    threadId,
    promptMessageId,
    answerMessageId: uuidv7(),
    modelId,
    ...(beside ? { beside: true as const } : {}),
  }),
  stopRun: (deviceId: string, runId: string): ClientOp => ({
    ...env(deviceId),
    type: "run.stop",
    runId,
  }),
  deleteThread: (deviceId: string, threadId: string): ClientOp => ({
    ...env(deviceId),
    type: "thread.delete",
    threadId,
  }),
};
