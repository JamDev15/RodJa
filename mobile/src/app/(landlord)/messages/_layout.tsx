import { Stack } from "expo-router";
import { stackOptions } from "../../../tabs";

export default function OfficeMessagesStack() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: "Messages" }} />
      <Stack.Screen name="[id]" options={{ title: "Conversation" }} />
    </Stack>
  );
}
