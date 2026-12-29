import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { isTenant, useAuth } from "../../auth";
import { tabOptions } from "../../tabs";
import { tabIcon as icon } from "../../tabIcon";

export default function TenantTabs() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  if (!isTenant(session)) return <Redirect href="/(landlord)" />;
  return (
    <Tabs screenOptions={tabOptions}>
      <Tabs.Screen name="index" options={{ title: "Bills", tabBarIcon: icon("receipt-outline") }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", headerShown: false, tabBarIcon: icon("chatbubbles-outline") }} />
      <Tabs.Screen name="repairs" options={{ title: "Repairs", tabBarIcon: icon("construct-outline") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("person-circle-outline") }} />
      <Tabs.Screen name="pay" options={{ href: null, title: "Pay" }} />
    </Tabs>
  );
}
