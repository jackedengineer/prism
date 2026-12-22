import type { PermissionRequest } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { StyleSheet } from "react-native";
import { Button } from "./button";
import { CompanyFacts } from "./company-facts";
import { Sheet } from "./sheet";
import { Text } from "./text";

/**
 * Asks once for each AI company, at the moment something would be sent to it (brief A7, and
 * both stores' rules). The buttons come after what is sent, in the same scroll, so nobody can
 * agree before passing it. Closing it in any way means no.
 */
export function PermissionSheet(props: { request: PermissionRequest }) {
  const { company, modelId, answer } = props.request;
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
      <CompanyFacts company={company} />
      <Button kind="main" label={`Allow ${company.name}`} onPress={() => answer(true)} />
      <Button label="Not now" onPress={() => answer(false)} />
      <Text variant="meta" color="textMuted" style={styles.note}>
        You can take this back any time, in Settings.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({ note: { textAlign: "center" } });
