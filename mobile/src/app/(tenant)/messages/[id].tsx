import { useLocalSearchParams } from "expo-router";
import { ThreadView } from "../../../messages";

export default function TenantThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ThreadView id={String(id)} apiBase="/api/tenant/messages" viewer="TENANT" />;
}
