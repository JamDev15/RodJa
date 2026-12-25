import { redirect } from "next/navigation";

// Export now lives at the bottom of Insights › Reports.
export default function ExportPage() {
  redirect("/dashboard/operations/reports#export");
}
