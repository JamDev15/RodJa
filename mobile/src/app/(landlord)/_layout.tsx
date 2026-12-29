import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { isTenant, useAuth } from "../../auth";
import { tabOptions } from "../../tabs";
import { tabIcon as icon } from "../../tabIcon";

export default function LandlordTabs() {
  const { session } = useAuth();
  if (!session) return <Redirect href="/login" />;
  if (isTenant(session)) return <Redirect href="/(tenant)" />;
  return (
    <Tabs screenOptions={tabOptions}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home-outline") }} />
      <Tabs.Screen name="approvals" options={{ title: "Payments", headerShown: false, tabBarIcon: icon("checkmark-done-outline") }} />
      <Tabs.Screen name="tenants" options={{ title: "Tenants", tabBarIcon: icon("people-outline") }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", headerShown: false, tabBarIcon: icon("chatbubbles-outline") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("person-circle-outline") }} />
    </Tabs>
  );
}
