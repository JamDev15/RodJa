import { ThreadList } from "../../../messages";

export default function TenantMessages() {
  return <ThreadList apiBase="/api/tenant/messages" routeBase="/(tenant)/messages" viewer="TENANT" />;
}
