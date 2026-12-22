import { formatCost, MODELS } from "@prism/models";
import type { Usage } from "@prism/protocol";
import { uuidv7 } from "uuidv7";
import { describe, expect, it } from "vitest";
import { AnthropicProvider } from "../src/run/anthropic";

/**
 * Asks each Claude model one tiny question through the app's own code, on the real API: about
 * a cent for all of them. Everything else is tested against a stand-in; this shows that the
 * real one accepts our requests, and that the key works and has credit. Run by Actions → Verify
 * settings, or `ANTHROPIC_API_KEY=… pnpm -F @prism/api live`.
 */
describe("Anthropic, live", () => {
  for (const model of MODELS.filter((m) => m.provider === "anthropic")) {
    it(`${model.label} answers`, async () => {
      const provider = new AnthropicProvider({ apiKey: process.env.ANTHROPIC_API_KEY });
      const started = Date.now();
      let text = "";
      let firstText = 0;
      let usage: Usage | undefined;
      const threadId = uuidv7();
      const events = provider.stream({
        modelId: model.id,
        messages: [
          {
            id: uuidv7(),
            threadId,
            parentId: null,
            role: "user",
            parts: [{ type: "text", text: "Reply with the single word: ready" }],
          },
        ],
        signal: AbortSignal.timeout(60_000),
      });
      for await (const ev of events) {
        if (ev.type === "text") {
          firstText ||= Date.now() - started;
          text += ev.text;
        } else usage = ev.usage;
      }
      expect(text.toLowerCase()).toContain("ready");
      expect(usage?.outputTokens).toBeGreaterThan(0);
      // Not estimated any more: the API's own final count reached us.
      expect(usage?.estimated ?? false).toBe(false);
      process.stdout.write(
        `ok: ${model.label} answered; first words after ${firstText} ms, ${usage?.inputTokens} in, ${usage?.outputTokens} out, ${usage?.costMicros} micro-dollars (${formatCost(usage?.costMicros ?? 0)})${usage?.servedBy ? `, by ${usage.servedBy}` : ""}\n`,
      );
    });
  }
});
