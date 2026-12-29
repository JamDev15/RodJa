import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth";
import { API_URL } from "../api";
import { Button, Field, Segmented } from "../ui";
import { colors, fonts, space } from "../theme";

type Mode = "tenant" | "landlord";

export default function Login() {
  const { session, signIn } = useAuth();
  const [mode, setMode] = useState<Mode>("tenant");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session) return <Redirect href="/" />;

  const ready = mode === "tenant" ? phone.trim() && pin : email.trim() && password;

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(mode === "tenant" ? { mode, phone: phone.trim(), pin } : { mode, email: email.trim(), password });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: space(3), marginBottom: space(2) }}>
            <Image source={require("../../assets/icon.png")} style={s.logo} accessibilityIgnoresInvertColors />
            <Text style={s.title}>
              Rent and bills, <Text style={s.accent}>sorted.</Text>
            </Text>
            <Text style={s.sub}>Sign in to TenantHub</Text>
          </View>

          <Segmented<Mode>
            options={[
              { value: "tenant", label: "I'm a tenant" },
              { value: "landlord", label: "I'm a landlord" },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
          />

          {mode === "tenant" ? (
            <>
              <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="09XX XXX XXXX" />
              <Field label="PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry autoComplete="off" placeholder="Your portal PIN" hint="Your landlord gave you this PIN." onSubmitEditing={submit} />
            </>
          ) : (
            <>
              <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" />
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
            </>
          )}

          {error ? (
            <Text style={s.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          <Button title="Sign in" onPress={submit} loading={busy} disabled={!ready} />

          {mode === "landlord" ? (
            <Pressable onPress={() => Linking.openURL(`${API_URL}/login`)} accessibilityRole="link" style={{ alignSelf: "center", padding: space(2) }}>
              <Text style={s.link}>Forgot your password?</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space(6), gap: space(4), flexGrow: 1, justifyContent: "center" },
  logo: { width: 72, height: 72, borderRadius: 18 },
  title: { fontFamily: fonts.serif, fontSize: 32, color: colors.ink, textAlign: "center" },
  accent: { fontFamily: fonts.serifItalic, color: colors.accent },
  sub: { fontFamily: fonts.sans, fontSize: 15, color: colors.muted },
  error: { fontFamily: fonts.sansMedium, color: colors.late, fontSize: 14 },
  link: { fontFamily: fonts.sansMedium, color: colors.accent, fontSize: 14 },
});
