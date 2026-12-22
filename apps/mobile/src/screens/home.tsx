import { StyleSheet, Text, View } from "react-native";

export function Home() {
  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        Prism
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 28, fontWeight: "600" },
});
