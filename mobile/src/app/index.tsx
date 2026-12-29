import { Redirect } from "expo-router";
import { isTenant, useAuth } from "../auth";

/** Opens the right part of the app for whoever is signed in. */
export default function Index() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  return <Redirect href={isTenant(session) ? "/(tenant)" : "/(landlord)"} />;
}
