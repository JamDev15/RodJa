import { Linking } from "react-native";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useAuth } from "./auth";
import { API_URL } from "./api";
import { Body, Button, Card, Heading, Label, Screen } from "./ui";

const ROLE: Record<string, string> = { LANDLORD: "Owner", STAFF: "Staff", TENANT: "Tenant" };

/** Account tab for both landlords and tenants. */
export function AccountScreen() {
  const { session, signOut } = useAuth();
  const user = session?.user;
  return (
    <Screen>
      <Heading accent="account">Your</Heading>
      <Card>
        <Label>Signed in as</Label>
        <Body bold>{user?.name ?? "—"}</Body>
        <Body muted>
          {ROLE[user?.role ?? ""] ?? user?.role}
          {user?.accountName ? ` · ${user.accountName}` : ""}
        </Body>
      </Card>
      {user?.role !== "TENANT" ? (
        <Card>
          <Body muted>Settings, reports, contracts and the other owner tools are on the TenantHub website.</Body>
          <Button title="Open the website" variant="secondary" onPress={() => Linking.openURL(`${API_URL}/dashboard`)} />
        </Card>
      ) : null}
      <Card>
        <Button title="Privacy policy" variant="secondary" onPress={() => Linking.openURL(`${API_URL}/privacy`)} />
        <Button title="Delete my account" variant="secondary" onPress={() => Linking.openURL(`${API_URL}/delete-account`)} />
        <Button title="Help: support@tenant-hub.app" variant="secondary" onPress={() => Linking.openURL("mailto:support@tenant-hub.app")} />
      </Card>
      <Button
        title="Sign out"
        variant="danger"
        onPress={async () => {
          await signOut();
          router.replace("/login");
        }}
      />
      <Body muted style={{ textAlign: "center" }}>TenantHub {Constants.expoConfig?.version ?? ""}</Body>
    </Screen>
  );
}
