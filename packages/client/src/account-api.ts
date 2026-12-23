import {
  AccountDeletion,
  AccountInfo,
  Allowance,
  AUTH_REQUEST_HEADER,
  type ContentReport,
  type ReportReason,
} from "@prism/protocol";

/** What people can say is wrong with an answer, in the order the design shows them. */
export const REPORT_REASONS: readonly { id: ReportReason; label: string }[] = [
  { id: "dangerous", label: "Dangerous or illegal" },
  { id: "hateful", label: "Hateful or cruel" },
  { id: "sexual", label: "Sexual" },
  { id: "private", label: "Shares someone’s private details" },
  { id: "wrong", label: "Wrong or made up" },
  { id: "other", label: "Something else" },
];

export interface AccountApiOptions {
  /** Origin of the API, or "" for this page's own. */
  url: string;
  getToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** React Native on Android waits forever on a connection that has gone quiet. */
const TIMEOUT_MS = 30_000;

export class AccountApiError extends Error {
  constructor(
    what: string,
    readonly status: number,
  ) {
    super(`${what} failed: ${status}`);
    this.name = "AccountApiError";
  }
}

/** What someone can do about a failed request, after a sentence saying what didn't happen. */
export function whatToDo(err: unknown): string {
  const status = err instanceof Error && "status" in err ? Number(err.status) : 0;
  if (status === 429) return "There were too many tries. Wait a while, then try again.";
  if (status === 409) return "Another account is signed in now. Reload, then try again.";
  if (status >= 500) return "Something went wrong on our side. Try again in a moment.";
  return "Check your connection and try again.";
}

/** The few requests about the account itself, which need a connection and aren't synced. */
export class AccountApi {
  constructor(private readonly opts: AccountApiOptions) {}

  async info(): Promise<AccountInfo> {
    const res = await this.call("GET", "/v1/account");
    if (!res.ok) throw new AccountApiError("account", res.status);
    return AccountInfo.parse(res.body);
  }

  /** What today's answers have cost against the day's limit. */
  async allowance(workspaceId: string): Promise<Allowance> {
    const res = await this.call("GET", `/v1/workspaces/${workspaceId}/allowance`);
    if (!res.ok) throw new AccountApiError("allowance", res.status);
    return Allowance.parse(res.body);
  }

  /**
   * Deletes this account for good. `userId` is the one the person was shown: the server
   * refuses if someone else is signed in by now. Repeating it is harmless.
   */
  async deleteAccount(userId: string): Promise<AccountDeletion> {
    const res = await this.call("DELETE", `/v1/account?user=${encodeURIComponent(userId)}`);
    if (!res.ok) throw new AccountApiError("delete account", res.status);
    return AccountDeletion.parse(res.body);
  }

  /** "gone" when the answer was deleted before the report arrived. */
  async report(report: ContentReport): Promise<"sent" | "gone"> {
    const res = await this.call("POST", "/v1/reports", report);
    if (res.status === 404) return "gone";
    if (!res.ok) throw new AccountApiError("report", res.status);
    return "sent";
  }

  private async call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ ok: boolean; status: number; body: unknown }> {
    const fetchImpl = this.opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    const stop = new AbortController();
    const work = async () => {
      const res = await fetchImpl(`${this.opts.url}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${await this.opts.getToken()}`,
          [AUTH_REQUEST_HEADER]: "1",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: stop.signal,
      });
      return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("The server took too long to answer."));
        stop.abort();
      }, this.opts.timeoutMs ?? TIMEOUT_MS);
    });
    try {
      return await Promise.race([work(), late]);
    } finally {
      clearTimeout(timer);
    }
  }
}
