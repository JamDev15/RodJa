import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
} from "react-native";
import { colors, fonts, radius, space } from "./theme";

export function Screen({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space(4), paddingBottom: space(10), gap: space(3) }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

/** Serif headline with an optional blue italic accent, like the website. */
export function Heading({ children, accent, sub }: { children?: ReactNode; accent?: string; sub?: string }) {
  return (
    <View style={{ gap: space(1), marginBottom: space(1) }}>
      <Text style={s.heading}>
        {children}
        {accent ? <Text style={s.accent}>{children ? " " : ""}{accent}</Text> : null}
      </Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }, style]} accessibilityRole="button">
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Body({ children, muted, bold, style }: { children: ReactNode; muted?: boolean; bold?: boolean; style?: object }) {
  return <Text style={[s.body, muted && s.mutedColor, bold && { fontFamily: fonts.sansBold }, style]}>{children}</Text>;
}

export function Big({ children, color }: { children: ReactNode; color?: string }) {
  return <Text style={[s.big, color ? { color } : null]}>{children}</Text>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space(3) }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: space(2) }} />;
}

type Tone = "paid" | "due" | "late" | "neutral" | "brand";
const TONES: Record<Tone, { bg: string; fg: string }> = {
  paid: { bg: colors.paidSoft, fg: colors.paid },
  due: { bg: colors.dueSoft, fg: colors.due },
  late: { bg: colors.lateSoft, fg: colors.late },
  neutral: { bg: colors.neutralSoft, fg: colors.muted },
  brand: { bg: colors.brandSoft, fg: colors.brand },
};

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  const t = TONES[tone];
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.pill, paddingHorizontal: space(2.5), paddingVertical: 3, alignSelf: "flex-start" }}>
      <Text style={{ color: t.fg, fontFamily: fonts.sansBold, fontSize: 12 }}>{children}</Text>
    </View>
  );
}

/** A payment or bill status as a colored pill. */
export function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, Tone]> = {
    approved: ["Paid", "paid"],
    paid: ["Paid", "paid"],
    submitted: ["Waiting for review", "due"],
    waiting: ["Waiting for review", "due"],
    pending: ["Unpaid", "neutral"],
    owed: ["Unpaid", "due"],
    late: ["Overdue", "late"],
    rejected: ["Not accepted", "late"],
    waived: ["Waived", "neutral"],
    upcoming: ["Upcoming", "neutral"],
  };
  const [label, tone] = map[status] ?? [status, "neutral" as Tone];
  return <Pill tone={tone}>{label}</Pill>;
}

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  loading?: boolean;
}) {
  const v = {
    primary: { bg: colors.brand, fg: colors.onBrand, border: colors.brand },
    secondary: { bg: colors.surface, fg: colors.ink, border: colors.line },
    danger: { bg: colors.surface, fg: colors.late, border: colors.late },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.55 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : <Text style={[s.buttonText, { color: v.fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: space(1.5) }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput placeholderTextColor={colors.faint} style={[s.input, props.multiline && { minHeight: 100, textAlignVertical: "top" }]} accessibilityLabel={label} {...props} />
      {hint ? <Text style={[s.muted, { fontSize: 12 }]}>{hint}</Text> : null}
    </View>
  );
}

/** Pick one of a few options (Landlord / Tenant, payment method…). */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[s.segment, on && s.segmentOn]}>
            <Text style={[s.segmentText, on && { color: colors.onBrand }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space(10), backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.brand} size="large" />
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ borderColor: colors.lateSoft, backgroundColor: "#fff8f7", gap: space(2) }}>
      <Body style={{ color: colors.late }}>{message}</Body>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
    </Card>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <Card style={{ alignItems: "center", paddingVertical: space(8), gap: space(1) }}>
      <Text style={[s.heading, { fontSize: 20, textAlign: "center" }]}>{title}</Text>
      {text ? <Text style={[s.muted, { textAlign: "center" }]}>{text}</Text> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  heading: { fontFamily: fonts.serif, fontSize: 28, color: colors.ink, lineHeight: 34 },
  accent: { fontFamily: fonts.serifItalic, color: colors.accent },
  muted: { fontFamily: fonts.sans, fontSize: 14, color: colors.muted, lineHeight: 20 },
  mutedColor: { color: colors.muted },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space(4), gap: space(2) },
  label: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.6 },
  body: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink, lineHeight: 22 },
  big: { fontFamily: fonts.serif, fontSize: 32, color: colors.ink },
  button: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space(4) },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 15 },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.ink },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space(3),
    paddingVertical: space(2.5),
    fontFamily: fonts.sans,
    fontSize: 16,
    color: colors.ink,
  },
  segmented: { flexDirection: "row", backgroundColor: colors.neutralSoft, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 42, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.brand },
  segmentText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.ink },
});
