import { redirect } from "next/navigation";

/** /tenant on its own opens the portal (sign-in first if needed). */
export default function TenantIndex() {
  redirect("/tenant/dashboard");
}
