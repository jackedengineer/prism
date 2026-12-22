import { Lexer, type Token } from "marked";

/**
 * Answers are Markdown from a model, so they are untrusted. Renderers turn tokens into their
 * own elements: raw HTML is shown as text, never parsed, and links must pass safeHref.
 */

const SAFE_LINK = /^(https?:|mailto:)/i;

export function safeHref(href: string): string | null {
  const h = href.trim();
  return SAFE_LINK.test(h) ? h : null;
}

/**
 * Splits text into blocks, reusing blocks already finished. Only the text after the last
 * finished block is lexed again (architecture §15).
 */
export class BlockCache {
  private frozen: Token[] = [];
  /** The text the frozen blocks were made from. */
  private source = "";

  blocks(text: string): Token[] {
    if (!text.startsWith(this.source)) {
      this.frozen = [];
      this.source = "";
    }
    const tail = Lexer.lex(text.slice(this.source.length), { gfm: true });
    const lastReal = tail.findLastIndex((t) => t.type !== "space");
    // Every block before the last is finished: more text can only change the last one.
    let consumed = this.source.length;
    for (let i = 0; i < lastReal; i++) {
      const t = tail[i] as Token;
      consumed += t.raw.length;
      if (t.type !== "space") this.frozen.push(t);
    }
    this.source = text.slice(0, consumed);
    return lastReal >= 0 ? [...this.frozen, tail[lastReal] as Token] : [...this.frozen];
  }
}
