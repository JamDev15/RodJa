import { Stack } from "expo-router";
import { stackOptions } from "../../../tabs";

export default function PaymentsStack() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: "Payments" }} />
      <Stack.Screen name="[id]" options={{ title: "Review payment" }} />
    </Stack>
  );
}
