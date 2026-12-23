import type { GestureResponderEvent } from "react-native";
import { StyleSheet, View } from "react-native";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

/**
 * The model's chip. It is in the same place in the message box's row and at the foot of the
 * list of models, so the press that opens the list closes it without the thumb moving (ADR
 * 0007, decision 6). `open` says which of the two this one is.
 */
export function ModelChip(props: {
  /** The model's full name, for a screen reader. */
  label: string;
  /** What the chip shows. */
  short: string;
  open: boolean;
  /** There is a list to open. Without one the chip only says which model answers. */
  canOpen: boolean;
  disabled?: boolean;
  onPress: (e: GestureResponderEvent) => void;
}) {
  const { color } = useTheme();
  return (
    <Press
      accessibilityLabel={`Model: ${props.label}`}
      {...(props.open ? { accessibilityHint: "Closes the list of models" } : {})}
      accessibilityState={props.canOpen ? { expanded: props.open } : {}}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[styles.chip, { backgroundColor: color.trayRaised }]}
    >
      <Text variant="ui" color="onTray" numberOfLines={1}>
        {props.short}
      </Text>
      {props.canOpen && (
        <View style={props.open ? styles.up : undefined}>
          <Icon name="down" color={props.open ? color.onTray : color.traySoft} small />
        </View>
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    maxWidth: "50%",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginRight: 4,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 18,
  },
  up: { transform: [{ rotate: "180deg" }] },
});
