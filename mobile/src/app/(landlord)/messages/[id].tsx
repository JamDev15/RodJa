import { useLocalSearchParams } from "expo-router";
import { ThreadView } from "../../../messages";

export default function OfficeThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ThreadView id={String(id)} apiBase="/api/operations/messages" viewer="ADMIN" />;
}
