import { colors, fonts } from "./theme";

export const tabOptions = {
  tabBarActiveTintColor: colors.brand,
  tabBarInactiveTintColor: colors.faint,
  tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 64, paddingBottom: 8, paddingTop: 6 },
  tabBarLabelStyle: { fontFamily: fonts.sansMedium, fontSize: 12 },
  headerStyle: { backgroundColor: colors.surface },
  headerTitleStyle: { fontFamily: fonts.sansBold, color: colors.ink },
  headerTintColor: colors.brand,
  headerShadowVisible: false,
  sceneStyle: { backgroundColor: colors.bg },
};

export const stackOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTitleStyle: { fontFamily: fonts.sansBold, color: colors.ink },
  headerTintColor: colors.brand,
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.bg },
};
