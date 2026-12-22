import {
  AccountDeletion,
  AccountInfo,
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
}

/** The few requests about the account itself, which need a connection and aren't synced. */
export class AccountApi {
  constructor(private readonly opts: AccountApiOptions) {}

  async info(): Promise<AccountInfo> {
    const res = await this.call("GET", "/v1/account");
    if (!res.ok) throw new Error(`account failed: ${res.status}`);
    return AccountInfo.parse(await res.json());
  }

  /** Deletes the account for good. Repeating it is harmless. */
  async deleteAccount(): Promise<AccountDeletion> {
    const res = await this.call("DELETE", "/v1/account");
    if (!res.ok) throw new Error(`delete account failed: ${res.status}`);
    return AccountDeletion.parse(await res.json());
  }

  /** "gone" when the answer was deleted before the report arrived. */
  async report(report: ContentReport): Promise<"sent" | "gone"> {
    const res = await this.call("POST", "/v1/reports", report);
    if (res.status === 404) return "gone";
    if (!res.ok) throw new Error(`report failed: ${res.status}`);
    return "sent";
  }

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const fetchImpl = this.opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    return fetchImpl(`${this.opts.url}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.opts.getToken()}`,
        [AUTH_REQUEST_HEADER]: "1",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
}
