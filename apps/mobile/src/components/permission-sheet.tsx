import type { PermissionRequest } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { Linking, StyleSheet, View } from "react-native";
import { space, useTheme } from "@/theme";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { Text } from "./text";

/**
 * Asks once for each AI company, at the moment something would be sent to it (brief A7, and
 * both stores' rules). The buttons come after what is sent, in the same scroll, so nobody can
 * agree before passing it. Closing it in any way means no.
 */
export function PermissionSheet(props: { request: PermissionRequest }) {
  const { company, modelId, answer } = props.request;
  const { color } = useTheme();
  const title = `Send your messages to ${company.name}?`;
  const model = modelInfo(modelId)?.label ?? "This model";
  return (
    <Sheet label={title} onClose={() => answer(false)}>
      <Text variant="lead" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="ui" color="textSoft">
        {model} comes from {company.name}. You haven’t allowed this company to receive your messages
        yet.
      </Text>
      <View>
        {company.facts.map((f) => (
          <View key={f.label} accessible style={[styles.fact, { borderColor: color.line }]}>
            <Text variant="ui" style={styles.term}>
              {f.label}
            </Text>
            <Text variant="ui" color="textSoft" style={styles.detail}>
              {f.text}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.links}>
        <Text
          variant="ui"
          accessibilityRole="link"
          style={styles.link}
          onPress={() => void Linking.openURL(company.termsUrl)}
        >
          {company.name}’s terms
        </Text>
        <Text
          variant="ui"
          accessibilityRole="link"
          style={styles.link}
          onPress={() => void Linking.openURL(company.privacyUrl)}
        >
          {company.name}’s privacy pages
        </Text>
      </View>
      <Button kind="main" label={`Allow ${company.name}`} onPress={() => answer(true)} />
      <Button label="Not now" onPress={() => answer(false)} />
      <Text variant="meta" color="textMuted" style={styles.note}>
        You can take this back any time, in the model list.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fact: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: space.medium,
    paddingVertical: space.small,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  term: { minWidth: 92, fontFamily: "Commissioner_600SemiBold" },
  detail: { flex: 1, minWidth: 180 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: space.base },
  link: { textDecorationLine: "underline", paddingVertical: space.medium },
  note: { textAlign: "center" },
});
