import { BlockCache, safeHref, splitLead } from "@prism/client";
import type { Token, Tokens } from "marked";
import { memo, type ReactNode, useEffect, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "@/theme";
import { Text } from "./text";

/**
 * An answer's Markdown as native text. Models write it, so it is untrusted: raw HTML is shown
 * as text and links open only if safeHref allows them. Finished blocks are parsed once and
 * kept (BlockCache), so a long answer doesn't re-render as it streams.
 */
export function Markdown(props: { text: string; streaming?: boolean }) {
  const blocks = useBlocks(props.text, props.streaming ?? false);
  return (
    <View style={styles.blocks}>
      {blocks.map((b, i) =>
        i === 0 && b.type === "paragraph" ? (
          <LeadParagraph key="lead" token={b as Tokens.Paragraph} />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: blocks only append; position is identity.
          <Block key={`${i}:${b.type}`} token={b} />
        ),
      )}
    </View>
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

function LeadParagraph(props: { token: Tokens.Paragraph }) {
  const split = splitLead(props.token.tokens ?? []);
  if (!split) return <Block token={props.token} />;
  return (
    <View style={styles.blocks}>
      <Text variant="lead" accessibilityRole="text">
        {inline(split.lead)}
      </Text>
      {split.rest.length > 0 && <Text>{inline(split.rest)}</Text>}
    </View>
  );
}

const Block = memo(function Block(props: { token: Token }): ReactNode {
  const t = props.token;
  switch (t.type) {
    case "space":
      return null;
    case "paragraph":
      return <Text>{inline((t as Tokens.Paragraph).tokens ?? [])}</Text>;
    case "heading":
      return (
        <Text variant="heading" accessibilityRole="header">
          {inline((t as Tokens.Heading).tokens ?? [])}
        </Text>
      );
    case "code":
      return <CodeBlock code={(t as Tokens.Code).text} />;
    case "list":
      return <List token={t as Tokens.List} />;
    case "blockquote":
      return <Quote token={t as Tokens.Blockquote} />;
    case "hr":
      return <Rule />;
    case "table":
      return <Table token={t as Tokens.Table} />;
    default:
      // html and anything unknown: the source, as text.
      return <Text>{t.raw.trimEnd()}</Text>;
  }
});

function inline(tokens: readonly Token[]): ReactNode[] {
  // biome-ignore lint/suspicious/noArrayIndexKey: a block's inline tokens are static once parsed.
  return tokens.map((t, i) => <Inline key={`${i}:${t.type}`} token={t} />);
}

function Inline(props: { token: Token }): ReactNode {
  const t = props.token;
  const { color, text } = useTheme();
  switch (t.type) {
    case "text": {
      const tx = t as Tokens.Text;
      return tx.tokens ? inline(tx.tokens) : tx.text;
    }
    case "escape":
      return (t as Tokens.Escape).text;
    case "strong":
      return (
        <Text style={{ fontFamily: text("lead").fontFamily }}>
          {inline((t as Tokens.Strong).tokens)}
        </Text>
      );
    case "em":
      return <Text style={styles.em}>{inline((t as Tokens.Em).tokens)}</Text>;
    case "del":
      return <Text style={styles.del}>{inline((t as Tokens.Del).tokens)}</Text>;
    case "codespan":
      return (
        <Text variant="code" style={{ backgroundColor: color.surface }}>
          {(t as Tokens.Codespan).text}
        </Text>
      );
    case "br":
      return "\n";
    case "link": {
      const l = t as Tokens.Link;
      const href = safeHref(l.href);
      if (!href) return <>{inline(l.tokens)}</>;
      return (
        <Text
          accessibilityRole="link"
          color="strand"
          style={styles.link}
          onPress={() => void Linking.openURL(href)}
        >
          {inline(l.tokens)}
        </Text>
      );
    }
    default:
      return t.raw;
  }
}

function CodeBlock(props: { code: string }) {
  const { color } = useTheme();
  return (
    <ScrollView
      horizontal
      style={[styles.code, { backgroundColor: color.surface, borderColor: color.line }]}
      contentContainerStyle={styles.codeInner}
      accessibilityLabel="Code"
    >
      <Text variant="code" selectable>
        {props.code}
      </Text>
    </ScrollView>
  );
}

function List(props: { token: Tokens.List }) {
  const { ordered, start, items } = props.token;
  const first = typeof start === "number" ? start : 1;
  return (
    <View style={styles.list}>
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: list items only append.
        <View key={i} style={styles.item}>
          <Text color="textSoft" style={styles.marker}>
            {ordered ? `${first + i}.` : "•"}
          </Text>
          <View style={styles.itemBody}>
            {item.tokens.map((b, j) =>
              b.type === "text" ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: static within an item.
                <Text key={j}>{inline((b as Tokens.Text).tokens ?? [b])}</Text>
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: static within an item.
                <Block key={j} token={b} />
              ),
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

function Quote(props: { token: Tokens.Blockquote }) {
  const { color } = useTheme();
  return (
    <View style={[styles.quote, { borderColor: color.lineStrong }]}>
      {props.token.tokens.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static.
        <Block key={i} token={b} />
      ))}
    </View>
  );
}

function Rule() {
  const { color } = useTheme();
  return <View style={[styles.rule, { backgroundColor: color.line }]} />;
}

/** Tables read row by row on a phone: each cell with its column's heading. */
function Table(props: { token: Tokens.Table }) {
  const { header, rows } = props.token;
  const { color } = useTheme();
  return (
    <View style={styles.list}>
      {rows.map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static.
        <View key={i} style={[styles.tableRow, { borderColor: color.line }]}>
          {row.map((cell, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static.
            <Text key={j}>
              <Text color="textMuted" variant="meta">
                {header[j]?.text ? `${header[j]?.text}: ` : ""}
              </Text>
              {inline(cell.tokens)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blocks: { gap: space.medium },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
  link: { textDecorationLine: "underline" },
  code: { borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth },
  codeInner: { padding: space.medium },
  list: { gap: space.small },
  item: { flexDirection: "row", gap: space.small },
  marker: { minWidth: 18 },
  itemBody: { flex: 1, gap: space.small },
  quote: { borderLeftWidth: 3, paddingLeft: space.medium, gap: space.small },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: space.small },
  tableRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.small, gap: space.tight },
});
