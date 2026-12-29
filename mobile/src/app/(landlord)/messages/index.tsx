import { ThreadList } from "../../../messages";

export default function OfficeMessages() {
  return <ThreadList apiBase="/api/operations/messages" routeBase="/(landlord)/messages" viewer="ADMIN" />;
}
