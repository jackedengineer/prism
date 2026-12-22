import type { Company } from "@prism/models";
import { Linking, StyleSheet, View } from "react-native";
import { space, useTheme } from "@/theme";
import { Text } from "./text";

/** What an AI company gets and may do with it, in the words people agree to, and its pages. */
export function CompanyFacts(props: { company: Company }) {
  const { company } = props;
  const { color } = useTheme();
  return (
    <>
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
    </>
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
});
