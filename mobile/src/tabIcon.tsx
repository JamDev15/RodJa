import Ionicons from "@expo/vector-icons/Ionicons";
import type { ColorValue } from "react-native";

type Icon = keyof typeof Ionicons.glyphMap;

/** A tab bar icon from Ionicons. */
export const tabIcon = (name: Icon) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
