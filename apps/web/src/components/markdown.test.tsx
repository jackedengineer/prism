// @vitest-environment node

import { BlockCache, safeHref } from "@prism/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "./markdown";

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe("markdown", () => {
  it("renders headings, lists, code, tables and emphasis", () => {
    const out = html(
      "# Plan\n\n- **one**\n- *two*\n\n```ts\nconst a = 1;\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |",
    );
    expect(out).toContain("<h2>Plan</h2>");
    expect(out).toContain("<strong>one</strong>");
    expect(out).toContain("<em>two</em>");
    expect(out).toContain("<code>const a = 1;</code>");
    expect(out).toContain("<td>2</td>");
  });

  it("shows raw HTML from a model as text, never as markup", () => {
    const out = html('<script>alert(1)</script>\n\nhi <img src=x onerror="alert(1)">');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("keeps only http, https and mailto links", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref(" JavaScript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("https://example.com")).toBe("https://example.com");
    const out = html("[bad](javascript:alert(1)) and [good](https://example.com)");
    expect(out).not.toContain("javascript:");
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
  });

  it("does not load images from answers", () => {
    expect(html("![chart](https://tracker.example/x.png)")).not.toContain("<img");
  });
});

describe("block cache", () => {
  it("reuses finished blocks as text streams in and re-lexes only the last", () => {
    const cache = new BlockCache();
    const full = "First paragraph.\n\nSecond paragraph that is still";
    const a = cache.blocks(full);
    const b = cache.blocks(`${full} being written.`);
    expect(a[0]).toBe(b[0]); // same object: React skips it
    expect(b).toHaveLength(2);
    expect(b[1]?.raw).toContain("being written.");
  });

  it("never freezes an open code block", () => {
    const cache = new BlockCache();
    cache.blocks("Intro.\n\n```js\nlet a = 1;\n\nlet b");
    const blocks = cache.blocks("Intro.\n\n```js\nlet a = 1;\n\nlet b = 2;\n```\n\nDone.");
    expect(blocks.map((t) => t.type)).toEqual(["paragraph", "code", "paragraph"]);
    expect(blocks[1]?.raw).toContain("let b = 2;");
  });

  it("matches a full parse at every step of a stream", () => {
    const text = "# T\n\nOne.\n\n- a\n- b\n\n```\ncode\n```\n\n> quote\n\nEnd **bold**.";
    const cache = new BlockCache();
    for (let i = 1; i <= text.length; i++) {
      const got = cache.blocks(text.slice(0, i)).map((t) => t.raw.trimEnd());
      const fresh = new BlockCache().blocks(text.slice(0, i)).map((t) => t.raw.trimEnd());
      expect(got).toEqual(fresh);
    }
  });

  it("starts over when the text is replaced rather than extended", () => {
    const cache = new BlockCache();
    cache.blocks("Old one.\n\nOld two.");
    expect(cache.blocks("New.").map((t) => t.raw)).toEqual(["New."]);
  });
});

describe("an answer that is arriving", () => {
  it("wraps each word, so new words can fade in", () => {
    const out = renderToStaticMarkup(<Markdown text={"Two **bold words** here"} streaming />);
    expect(out).toContain('<span class="w">Two </span>');
    expect(out).toContain(
      '<strong><span class="w">bold </span><span class="w">words</span></strong>',
    );
    expect(out).toContain('<span class="w">here</span>');
  });

  it("is plain text once finished, and code is never split", () => {
    expect(html("Two words")).toBe('<div class="prose-answer"><p>Two words</p></div>');
    const out = renderToStaticMarkup(<Markdown text={"`a b`\n\n```\nc d\n```"} streaming />);
    expect(out).toContain("<code>a b</code>");
    expect(out).toContain("<code>c d</code>");
  });
});
