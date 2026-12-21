import { Lexer, type Token, type Tokens } from "marked";
import { Fragment, memo, type ReactNode, useEffect, useRef, useState } from "react";
import { CopyButton } from "./copy-button";
import { splitLead } from "./lead";

/**
 * Answers are Markdown from a model, so they are untrusted. Tokens are turned into React
 * elements: raw HTML is shown as text, never parsed, and links must be http, https or mailto.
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

export function Markdown(props: { text: string; streaming?: boolean }) {
  const blocks = useBlocks(props.text, props.streaming ?? false);
  return (
    <div className="prose-answer">
      {blocks.map((b, i) =>
        // Blocks only ever append, so position is a stable identity; finished blocks keep their
        // key and token object, so memo skips them. The opening paragraph carries the lead.
        i === 0 && b.type === "paragraph" ? (
          <LeadParagraph key="lead" token={b as Tokens.Paragraph} />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: append-only list, see above.
          <Block key={`${i}:${b.type}`} token={b} />
        ),
      )}
    </div>
  );
}

/** While streaming, parse at most once per frame. */
function useBlocks(text: string, streaming: boolean): Token[] {
  const cache = useRef(new BlockCache());
  const [blocks, setBlocks] = useState(() => cache.current.blocks(text));
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => {
    if (!streaming) {
      setBlocks(cache.current.blocks(text));
      return;
    }
    const frame = requestAnimationFrame(() => setBlocks(cache.current.blocks(latest.current)));
    return () => cancelAnimationFrame(frame);
  }, [text, streaming]);
  return blocks;
}

const Block = memo(function Block({ token }: { token: Token }) {
  return <>{renderBlock(token)}</>;
});

/** An answer's opening paragraph: its first sentence is the lead, set larger. */
const LeadParagraph = memo(function LeadParagraph({ token }: { token: Tokens.Paragraph }) {
  const split = splitLead(token.tokens);
  if (!split) return <p>{inline(token.tokens)}</p>;
  return (
    <>
      <p className="lead">{inline(split.lead)}</p>
      {split.rest.length > 0 && <p>{inline(split.rest)}</p>}
    </>
  );
});

export function renderBlock(t: Token): ReactNode {
  switch (t.type) {
    case "heading": {
      const h = t as Tokens.Heading;
      // Answers sit under the thread title, so their headings start at level 2.
      const level = Math.min(6, h.depth + 1);
      const Tag = `h${level}` as "h2";
      return <Tag>{inline(h.tokens)}</Tag>;
    }
    case "paragraph":
      return <p>{inline((t as Tokens.Paragraph).tokens)}</p>;
    case "code": {
      const c = t as Tokens.Code;
      return (
        <div className="code-block">
          <div className="code-bar">
            <span>{c.lang || "code"}</span>
            <CopyButton text={c.text} label="Copy code" />
          </div>
          {/* Scrolls sideways inside its own area (brief A2). */}
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard (WCAG 2.1.1). */}
          <pre tabIndex={0}>
            <code>{c.text}</code>
          </pre>
        </div>
      );
    }
    case "blockquote":
      return <blockquote>{(t as Tokens.Blockquote).tokens.map(keyed)}</blockquote>;
    case "list": {
      const l = t as Tokens.List;
      const items = l.items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: list items have no identity of their own.
        <li key={i}>{item.tokens.map(keyed)}</li>
      ));
      return l.ordered ? <ol start={l.start || 1}>{items}</ol> : <ul>{items}</ul>;
    }
    case "table": {
      const tb = t as Tokens.Table;
      return (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard (WCAG 2.1.1).
        <div className="table-wrap" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {tb.header.map((c, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional.
                  <th key={i} style={{ textAlign: c.align ?? undefined }}>
                    {inline(c.tokens)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tb.rows.map((row, r) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional.
                <tr key={r}>
                  {row.map((c, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns are positional.
                    <td key={i} style={{ textAlign: c.align ?? undefined }}>
                      {inline(c.tokens)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "hr":
      return <hr />;
    case "space":
      return null;
    case "html":
      return <p>{(t as Tokens.HTML).text}</p>;
    case "text": {
      const tx = t as Tokens.Text;
      return tx.tokens ? inline(tx.tokens) : tx.text;
    }
    default:
      return <p>{t.raw}</p>;
  }
}

function keyed(t: Token, i: number): ReactNode {
  return <Fragment key={i}>{renderBlock(t)}</Fragment>;
}

function inline(tokens: Token[] | undefined): ReactNode {
  if (!tokens) return null;
  // biome-ignore lint/suspicious/noArrayIndexKey: inline tokens have no identity and are re-rendered as a whole.
  return tokens.map((t, i) => <Fragment key={i}>{renderInline(t)}</Fragment>);
}

function renderInline(t: Token): ReactNode {
  switch (t.type) {
    case "text": {
      const tx = t as Tokens.Text;
      return tx.tokens ? inline(tx.tokens) : tx.text;
    }
    case "escape":
      return (t as Tokens.Escape).text;
    case "strong":
      return <strong>{inline((t as Tokens.Strong).tokens)}</strong>;
    case "em":
      return <em>{inline((t as Tokens.Em).tokens)}</em>;
    case "del":
      return <del>{inline((t as Tokens.Del).tokens)}</del>;
    case "codespan":
      return <code>{(t as Tokens.Codespan).text}</code>;
    case "br":
      return <br />;
    case "link": {
      const l = t as Tokens.Link;
      const href = safeHref(l.href);
      if (!href) return inline(l.tokens);
      return (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {inline(l.tokens)}
        </a>
      );
    }
    case "image": {
      // Images from answers are not loaded: a remote image would tell its host who read it.
      const im = t as Tokens.Image;
      return <span className="text-muted">[image: {im.text || "untitled"}]</span>;
    }
    case "html":
      return (t as Tokens.HTML).text;
    default:
      return t.raw;
  }
}
