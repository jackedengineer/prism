/** What the runner Worker (apps/runner) hosts. */
export { RunObject } from "./object";

export async function runnerFetch(): Promise<Response> {
  return new Response("Not found", { status: 404 });
}
