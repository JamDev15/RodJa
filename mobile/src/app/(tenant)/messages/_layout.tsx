import { Stack } from "expo-router";
import { stackOptions } from "../../../tabs";

export default function TenantMessagesStack() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: "Messages" }} />
      <Stack.Screen name="new" options={{ title: "New message" }} />
      <Stack.Screen name="[id]" options={{ title: "Conversation" }} />
    </Stack>
  );
}
