import { NewThread } from "../../../messages";

export default function TenantNewMessage() {
  return <NewThread apiBase="/api/tenant/messages" routeBase="/(tenant)/messages" />;
}
