import type { Token, Tokens } from "marked";

/**
 * The first sentence of an answer is set larger, because it is usually the answer (design
 * notes; token `lead`). A first sentence longer than this reads as a paragraph, so it gets no
 * lead.
 */
export const LEAD_MAX = 200;

/** Words that end in a full stop without ending a sentence. */
const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "st",
  "jr",
  "sr",
  "vs",
  "etc",
  "no",
  "approx",
  "inc",
  "ltd",
  "fig",
  "cf",
]);
const CLOSER = /["')\]”’]/;

/** The text a reader sees in inline tokens. */
export function plainText(tokens: readonly Token[]): string {
  return tokens.map(plainOf).join("");
}

function plainOf(t: Token): string {
  switch (t.type) {
    case "text": {
      const tx = t as Tokens.Text;
      return tx.tokens ? plainText(tx.tokens) : tx.text;
    }
    case "escape":
    case "codespan":
      return (t as Tokens.Escape | Tokens.Codespan).text;
    case "br":
      return "\n";
    default: {
      const nested = (t as { tokens?: Token[] }).tokens;
      return nested ? plainText(nested) : t.raw;
    }
  }
}

/**
 * Splits a paragraph's inline tokens after its first sentence. Sentences end only in plain
 * text or right after a whole bold, italic, link or code span, never inside one. A paragraph
 * with no sentence end yet (a single sentence, or one still arriving) is all lead. Returns null
 * when the first sentence is too long to be a lead.
 */
export function splitLead(tokens: readonly Token[]): { lead: Token[]; rest: Token[] } | null {
  const text = plainText(tokens);
  for (let i = 0; i < text.length; i++) {
    if (!".?!".includes(text[i] as string)) continue;
    const end = sentenceEnd(text, i);
    if (end === null) continue;
    if (end > LEAD_MAX) return null;
    const parts = splitAt(tokens, end);
    if (parts) return { lead: parts[0], rest: trimStart(parts[1]) };
  }
  return text.trim().length <= LEAD_MAX ? { lead: [...tokens], rest: [] } : null;
}

/** Where the sentence ending at `i` ends (after closing quotes), or null if it doesn't end. */
function sentenceEnd(s: string, i: number): number | null {
  if (s[i] === ".") {
    const before = s.slice(0, i).split(/\s/).at(-1) ?? "";
    if (before.includes(".")) return null; // e.g., i.e., U.S.
    if (/^\p{L}$/u.test(before)) return null; // an initial: J. Smith
    if (ABBREVIATIONS.has(before.toLowerCase())) return null;
  }
  let j = i + 1;
  while (j < s.length && CLOSER.test(s[j] as string)) j++;
  if (j >= s.length) return j; // the paragraph ends here
  if (!/\s/.test(s[j] as string)) return null; // 3.5, example.com
  let k = j;
  while (k < s.length && /\s/.test(s[k] as string)) k++;
  if (k >= s.length) return j;
  // A new sentence doesn't start in lower case.
  return /\p{Ll}/u.test(s[k] as string) ? null : j;
}

/** Splits at a plain-text offset: between tokens, or inside a plain text token only. */
function splitAt(tokens: readonly Token[], offset: number): [Token[], Token[]] | null {
  let pos = 0;
  for (let n = 0; n < tokens.length; n++) {
    const t = tokens[n] as Token;
    const len = plainOf(t).length;
    if (offset === pos) return [tokens.slice(0, n), tokens.slice(n)];
    if (offset < pos + len) {
      const tx = t as Tokens.Text;
      if (t.type !== "text" || tx.tokens) return null;
      const cut = offset - pos;
      return [
        [...tokens.slice(0, n), textToken(tx.text.slice(0, cut))],
        [textToken(tx.text.slice(cut)), ...tokens.slice(n + 1)],
      ];
    }
    pos += len;
  }
  return offset === pos ? [[...tokens], []] : null;
}

function trimStart(tokens: Token[]): Token[] {
  const [first, ...rest] = tokens;
  if (first?.type !== "text" || (first as Tokens.Text).tokens) return tokens;
  const text = (first as Tokens.Text).text.trimStart();
  return text ? [textToken(text), ...rest] : rest;
}

function textToken(text: string): Tokens.Text {
  return { type: "text", raw: text, text };
}
