import { Lexer, type Token, type Tokens } from "marked";
import { describe, expect, it } from "vitest";
import { plainText, splitLead } from "./lead";

function para(md: string): Token[] {
  const first = Lexer.lex(md, { gfm: true })[0] as Tokens.Paragraph;
  return first.tokens;
}

function split(md: string) {
  const r = splitLead(para(md));
  return r && { lead: plainText(r.lead), rest: plainText(r.rest) };
}

describe("splitLead", () => {
  it("takes the first sentence as the lead and keeps the rest of the paragraph", () => {
    expect(split("Yes. The rest of the reasons follow here.")).toEqual({
      lead: "Yes.",
      rest: "The rest of the reasons follow here.",
    });
    expect(split("Is it safe? Mostly, with care.")).toEqual({
      lead: "Is it safe?",
      rest: "Mostly, with care.",
    });
  });

  it("doesn't end a sentence at abbreviations, initials or decimals", () => {
    expect(split("Use a flat fee, e.g. per seat, for now. Then revisit.")?.lead).toBe(
      "Use a flat fee, e.g. per seat, for now.",
    );
    expect(split("Ask J. Smith first. She knows.")?.lead).toBe("Ask J. Smith first.");
    expect(split("It grew 3.5 times. That is fast.")?.lead).toBe("It grew 3.5 times.");
    expect(split("See Dr. Lee about it. Soon.")?.lead).toBe("See Dr. Lee about it.");
  });

  it("ends a sentence after bold text that ends with a full stop", () => {
    expect(split("**Short answer: yes.** Here is why.")).toEqual({
      lead: "Short answer: yes.",
      rest: "Here is why.",
    });
  });

  it("makes a one-sentence paragraph all lead, including one still arriving", () => {
    expect(split("Charge per seat.")).toEqual({ lead: "Charge per seat.", rest: "" });
    expect(split("The short answer is")).toEqual({ lead: "The short answer is", rest: "" });
  });

  it("gives no lead when the first sentence is too long to read as one", () => {
    expect(split(`${"word ".repeat(60)}end. More.`)).toBeNull();
    expect(split("word ".repeat(60))).toBeNull();
  });

  it("keeps links and code whole", () => {
    expect(split("See [the docs. Really](https://a.example) first. Then go.")?.lead).toBe(
      "See the docs. Really first.",
    );
    expect(split("Run `a. B` now. Done.")?.lead).toBe("Run a. B now.");
  });
});
