import { getRandomValues } from "expo-crypto";

// Ids (uuidv7) and trace ids need crypto.getRandomValues, which React Native doesn't provide.
// expo-crypto's comes from the platform's secure random source. Imported first in _layout.
const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (typeof g.crypto?.getRandomValues !== "function") {
  g.crypto = Object.assign(g.crypto ?? {}, { getRandomValues });
}
