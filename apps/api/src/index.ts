import {
  formatTraceparent,
  type Logger,
  newTraceContext,
  parseTraceparent,
  statusClass,
  type TraceContext,
} from "@prism/observability";
import {
  type AccountDeletion,
  type AccountInfo,
  type Allowance,
  ClientOp,
  ContentReport,
  Id,
  MAX_OPS_PER_PUSH,
  TelemetryBatch,
} from "@prism/protocol";
import * as Sentry from "@sentry/cloudflare";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { appCode, appRedeem, appRefresh, appSignOut } from "./accounts/app";
import { deleteAccount, finishDeletions } from "./accounts/deletion";
import {
  authNonce,
  devSignIn,
  googleSignIn,
  refreshSession,
  requireAccountRequest,
  signOut,
} from "./accounts/http";
import { withAccounts } from "./accounts/index";
import { authenticate, issueToken, type Principal, requireWorkspace } from "./auth";
import type { AppEnv } from "./env";
import { errorResponse, fail, HttpError, workspaceGone } from "./http";
import { makeLogger, makeMetrics, sentryOptions } from "./telemetry";
import type { Caller } from "./workspace/object";
import { WorkspaceObject as WorkspaceObjectBase } from "./workspace/object";

export const WorkspaceObject = Sentry.instrumentDurableObjectWithSentry(
  sentryOptions,
  WorkspaceObjectBase,
);

interface Ctx {
  request: Request;
  env: AppEnv;
  url: URL;
  trace: TraceContext;
  log: Logger;
}

type Handler = (ctx: Ctx, params: Record<string, string>) => Promise<Response>;

/** Route templates double as low-cardinality metric labels. */
const ROUTES: { method: string; template: string; pattern: URLPattern; handler: Handler }[] = [];
function route(method: string, template: string, handler: Handler) {
  ROUTES.push({ method, template, pattern: new URLPattern({ pathname: template }), handler });
}

route("GET", "/health", async ({ env }) => Response.json({ ok: true, env: env.ENVIRONMENT }));

const DevTokenBody = z.object({
  userId: Id.optional(),
  deviceId: Id.optional(),
  workspaceId: Id.optional(),
});
/** Development only: real sign-in arrives in Phase 1. */
route("POST", "/dev/token", async ({ request, env }) => {
  if (env.ENVIRONMENT !== "development") throw fail("not_found", "Not found.");
  const body = DevTokenBody.parse(await readJson(request, true));
  const p: Principal = {
    userId: body.userId ?? uuidv7(),
    deviceId: body.deviceId ?? uuidv7(),
    workspaceIds: [body.workspaceId ?? uuidv7()],
  };
  const token = await issueToken(env.AUTH_SECRET, p);
  return Response.json({
    token,
    userId: p.userId,
    deviceId: p.deviceId,
    workspaceId: p.workspaceIds[0],
  });
});

route("GET", "/v1/auth/nonce", async ({ request, env }) => authNonce(request, env));
route("POST", "/v1/auth/google", async ({ request, env }) =>
  googleSignIn(request, env, await readJson(request)),
);
route("POST", "/v1/auth/refresh", async ({ request, env }) => refreshSession(request, env));
route("POST", "/v1/auth/sign-out", async ({ request, env }) => signOut(request, env));
route("POST", "/v1/auth/app-code", async ({ request, env }) =>
  appCode(request, env, await readJson(request)),
);
route("POST", "/v1/auth/app-redeem", async ({ request, env }) =>
  appRedeem(request, env, await readJson(request)),
);
route("POST", "/v1/auth/app-refresh", async ({ request, env }) =>
  appRefresh(request, env, await readJson(request)),
);
route("POST", "/v1/auth/app-sign-out", async ({ request, env }) =>
  appSignOut(request, env, await readJson(request)),
);
route("POST", "/dev/sign-in", async ({ request, env }) =>
  devSignIn(request, env, await readJson(request, true)),
);

route("GET", "/v1/workspaces/:id/sync", async (ctx, { id }) => {
  const { request, env } = ctx;
  if (request.headers.get("Upgrade") !== "websocket") {
    throw fail("bad_request", "Expected a WebSocket upgrade.");
  }
  const caller = await callerFor(ctx, workspaceParam(id));
  const headers = new Headers(request.headers);
  headers.set("x-prism-user", caller.userId);
  headers.set("x-prism-device", caller.deviceId);
  headers.set("x-prism-workspace", caller.workspaceId);
  headers.set("x-prism-exp", String(caller.expiresAt));
  headers.set("x-prism-blocked", caller.blocked ? "1" : "0");
  headers.set("traceparent", formatTraceparent(ctx.trace));
  const workspace = env.WORKSPACE.getByName(caller.workspaceId);
  const res = await workspace.fetch(new Request(request, { headers }));
  if (res.status === 401) throw await erased(ctx, caller);
  return res;
});

const PushBody = z.object({ ops: z.array(ClientOp).min(1).max(MAX_OPS_PER_PUSH) });
route("POST", "/v1/workspaces/:id/changes", async (ctx, { id }) => {
  const caller = await callerFor(ctx, workspaceParam(id));
  const body = PushBody.parse(await readJson(ctx.request));
  const result = await ctx.env.WORKSPACE.getByName(caller.workspaceId).push(caller, body.ops);
  if (!result) throw await erased(ctx, caller);
  return Response.json(result);
});

route("GET", "/v1/workspaces/:id/snapshot", async (ctx, { id }) => {
  const caller = await callerFor(ctx, workspaceParam(id));
  const snap = await ctx.env.WORKSPACE.getByName(caller.workspaceId).snapshot(caller);
  if (!snap) throw await erased(ctx, caller);
  return Response.json(snap, { headers: { "Cache-Control": "no-store" } });
});

/** Today's spending against the day's limit: Settings shows it, and the app says when it is used up. */
route("GET", "/v1/workspaces/:id/allowance", async (ctx, { id }) => {
  const caller = await callerFor(ctx, workspaceParam(id));
  const today = await ctx.env.WORKSPACE.getByName(caller.workspaceId).allowance(caller);
  if (!today) throw await erased(ctx, caller);
  return Response.json(today satisfies Allowance, { headers: { "Cache-Control": "no-store" } });
});

route("GET", "/v1/account", async ({ request, env }) => {
  const p = await authenticate(request, env.AUTH_SECRET);
  const account = await withAccounts(env.ACCOUNTS.connectionString, (a) => a.account(p.userId));
  if (!account) throw workspaceGone();
  return Response.json(account satisfies AccountInfo, { headers: { "Cache-Control": "no-store" } });
});

/** From the app and from the public page (Google Play and the App Store require both). */
route("DELETE", "/v1/account", async ({ request, env, url, log }) => {
  const p = await requireAccountRequest(request, env);
  // The app says whose account it showed. If another tab has since signed in as someone else,
  // the token is theirs, and it must not be their account that goes.
  const shown = Id.safeParse(url.searchParams.get("user"));
  if (!shown.success) throw fail("bad_request", "Say which account to delete.");
  if (shown.data !== p.userId) {
    throw fail("conflict", "You're signed in to a different account now. Reload and try again.", {
      action: "reload",
    });
  }
  const done = await deleteAccount(env, p, log);
  const body: AccountDeletion = { status: done ? "deleted" : "deleting" };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
});

/** Someone reports an answer. The app names it; the words come from our own copy. */
route("POST", "/v1/reports", async ({ request, env, log }) => {
  const p = await requireAccountRequest(request, env);
  const report = ContentReport.parse(await readJson(request));
  const missing = () => fail("not_found", "That answer doesn't exist any more.");
  if (!p.workspaceIds.includes(report.workspaceId)) throw missing();
  const said = await env.WORKSPACE.getByName(report.workspaceId).reportedAnswer(report.runId);
  if (!said) throw missing();
  const { id, runId, reason, note } = report;
  const isNew = await withAccounts(env.ACCOUNTS.connectionString, (a) =>
    a.saveReport({ id, userId: p.userId, runId, reason, note, ...said }),
  );
  if (isNew) {
    makeMetrics(env).record("content_report", { reason, model: said.model });
    // An error, so that Sentry tells the owner. Ids only: the words stay in our database.
    log.error("report.received", {
      issue: id,
      runId,
      reason,
      model: said.model,
      err: new Error(`An answer was reported: ${reason}`),
    });
  }
  return new Response(null, { status: 201 });
});

/**
 * Timings from the apps (echo, first words, start-up, web vitals). Only allowlisted names and
 * numbers get through, so no content can reach the metrics store; labels stay low-cardinality.
 */
route("POST", "/v1/telemetry", async ({ request, env }) => {
  await authenticate(request, env.AUTH_SECRET);
  const batch = TelemetryBatch.parse(await readJson(request));
  const metrics = makeMetrics(env);
  for (const p of batch.points) {
    metrics.record("client_timing", { metric: p.name, platform: p.platform }, { value: p.value });
  }
  return new Response(null, { status: 204 });
});

route("GET", "/v1/runs/:id/events", async (ctx, { id }) => {
  const p = await authenticate(ctx.request, ctx.env.AUTH_SECRET);
  const runId = Id.safeParse(id);
  if (!runId.success) throw fail("not_found", "That answer doesn't exist.");
  const headers = new Headers();
  headers.set("x-prism-workspaces", p.workspaceIds.join(","));
  const lastEventId = ctx.request.headers.get("Last-Event-ID");
  if (lastEventId) headers.set("Last-Event-ID", lastEventId);
  return ctx.env.RUN.getByName(runId.data).fetch(
    new Request(`https://run${ctx.url.pathname}${ctx.url.search}`, { headers }),
  );
});

export default Sentry.withSentry(sentryOptions, {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const started = performance.now();
    const url = new URL(request.url);
    const trace = parseTraceparent(request.headers.get("traceparent")) ?? newTraceContext();
    const log = makeLogger(env, "api").child({ traceId: trace.traceId, entryPoint: "http" });
    const cors = corsHeaders(request, env);
    let template = "unmatched";
    let response: Response;

    if (request.method === "OPTIONS" && cors) {
      return new Response(null, { status: 204, headers: cors });
    }
    try {
      const match = ROUTES.find((r) => r.method === request.method && r.pattern.test(url));
      if (!match) throw fail("not_found", "Not found.");
      template = match.template;
      const params = match.pattern.exec(url)?.pathname.groups ?? {};
      response = await match.handler(
        { request, env, url, trace, log },
        params as Record<string, string>,
      );
    } catch (err) {
      response = toErrorResponse(err, log, template);
    }

    const durationMs = Math.round(performance.now() - started);
    makeMetrics(env).record(
      "http_request",
      { route: template, method: request.method, status: statusClass(response.status) },
      { durationMs },
    );
    log.info("http.request", {
      method: request.method,
      route: template,
      status: response.status,
      durationMs,
    });
    if (response.status === 101) return response;
    const headers = new Headers(response.headers);
    headers.set("traceparent", formatTraceparent(trace));
    if (cors) for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },

  /** Every hour (`triggers` in wrangler.jsonc). */
  async scheduled(_controller, env): Promise<void> {
    const { traceId } = newTraceContext();
    const log = makeLogger(env, "api").child({ traceId, entryPoint: "cron" });
    try {
      await finishDeletions(env, log);
    } catch (err) {
      log.error("job.deletions_failed", { err });
      throw err;
    }
  },
} satisfies ExportedHandler<AppEnv>);

// ---- helpers ----

async function callerFor(ctx: Ctx, workspaceId: string): Promise<Caller> {
  const p = await authenticate(ctx.request, ctx.env.AUTH_SECRET);
  requireWorkspace(p, workspaceId);
  return {
    userId: p.userId,
    deviceId: p.deviceId,
    workspaceId,
    traceparent: formatTraceparent(ctx.trace),
    expiresAt: p.expiresAt ?? Number.POSITIVE_INFINITY,
    blocked: p.blocked ?? false,
  };
}

/**
 * The workspace was erased, so its account was deleted. A database restored from an older
 * backup may not know: deleting it again is quick when there is nothing left to do, and the
 * device then hears `account_deleted` when it asks for a new token.
 */
async function erased(ctx: Ctx, caller: Caller): Promise<HttpError> {
  const who = { userId: caller.userId, workspaceIds: [caller.workspaceId] };
  await deleteAccount(ctx.env, who, ctx.log);
  return workspaceGone();
}

function workspaceParam(id: string | undefined): string {
  const parsed = Id.safeParse(id);
  if (!parsed.success) throw fail("not_found", "That workspace doesn't exist.");
  return parsed.data;
}

const MAX_BODY = 4_000_000;
async function readJson(request: Request, allowEmpty = false): Promise<unknown> {
  const length = Number(request.headers.get("Content-Length") ?? 0);
  if (length > MAX_BODY) throw fail("bad_request", "That request is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY) throw fail("bad_request", "That request is too large.");
  if (!text && allowEmpty) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw fail("bad_request", "That request isn't valid JSON.");
  }
}

function toErrorResponse(err: unknown, log: Logger, route: string): Response {
  if (err instanceof HttpError) return errorResponse(err);
  if (err instanceof z.ZodError) {
    log.info("http.invalid", {
      route,
      issues: err.issues.length,
      path: err.issues[0]?.path.join("."),
    });
    return errorResponse(fail("bad_request", "Some of that request isn't valid."));
  }
  log.error("http.unhandled", { route, err });
  return errorResponse(
    fail("internal", "Something went wrong on our side. Please try again.", { retryable: true }),
  );
}

function corsHeaders(request: Request, env: AppEnv): Record<string, string> | null {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim());
  if (!allowed.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, traceparent, Last-Event-ID",
    "Access-Control-Expose-Headers": "traceparent",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}
