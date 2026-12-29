import { useMemo, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as Clipboard from "expo-clipboard";
import { api, authHeaders, fileUrl, photoPart } from "../../api";
import { useData } from "../../useData";
import { payMethodFor, type PaymentInfo } from "../../billing";
import { money, monthLabel } from "../../format";
import { Body, Button, Card, Divider, Empty, ErrorBox, Heading, Label, Loading, Row, Screen } from "../../ui";
import { colors, fonts, radius, space } from "../../theme";

export default function Pay() {
  const { data, error, loading, refresh } = useData<PaymentInfo>("/api/tenant/payment-info");
  const [skipped, setSkipped] = useState<string[]>([]);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [proof, setProof] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState(false);

  // Same rules as the website's pay page: every bill not already waiting is
  // ticked at first; if everything is waiting, the tenant can send again.
  const items = useMemo(() => (data?.bills ?? []).flatMap((b) => b.items.map((i) => ({ ...i, month: b.month, key: `${b.ledgerId}:${i.kind}` }))), [data]);
  const allWaiting = items.length > 0 && items.every((i) => i.waiting);
  const choosable = items.filter((i) => allWaiting || !i.waiting);
  const paying = choosable.filter((i) => !skipped.includes(i.key));
  const total = items.length ? paying.reduce((s, i) => s + i.amount, 0) : data?.rentAmount ?? 0;
  const method = data?.methods.find((m) => m.id === methodId) ?? data?.methods[0] ?? null;

  async function choose(from: "camera" | "library") {
    if (from === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setSendError("Allow camera access in your phone settings, or choose a photo instead.");
        return;
      }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const res = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) {
      setProof(res.assets[0]);
      setSendError(null);
    }
  }

  async function submit() {
    if (!proof) return;
    setSending(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.append("file", photoPart(proof.uri, proof.mimeType, proof.fileName));
      form.append("method", method ? payMethodFor(method.type) : "cash");
      for (const key of new Set(paying.map((i) => i.key))) form.append("bill", key);
      await api.form("/api/tenant/pay", form);
      setDone(true);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Couldn't send your payment");
    } finally {
      setSending(false);
    }
  }

  if (loading && !data) return <Loading />;
  if (error && !data) return <Screen><ErrorBox message={error} onRetry={refresh} /></Screen>;
  if (!data) return null;

  if (done) {
    return (
      <Screen>
        <Heading accent="sent!" sub="Your landlord will check your proof and mark your bills paid.">Payment</Heading>
        <Button title="Back to my bills" onPress={() => router.replace("/(tenant)")} />
      </Screen>
    );
  }

  if (!data.canSubmit) {
    return (
      <Screen>
        <Empty title="Nothing to pay right now" text="New bills from your landlord will show on your Bills tab." />
        <Button title="Back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading accent="proof" sub="Pay your landlord with GCash, Maya or bank transfer, then send a photo of the receipt here.">Pay and send</Heading>

      {items.length ? (
        <Card>
          <Label>1 · What you’re paying</Label>
          {choosable.map((i) => {
            const on = !skipped.includes(i.key);
            return (
              <Pressable
                key={i.key}
                onPress={() => setSkipped((s) => (on ? [...s, i.key] : s.filter((k) => k !== i.key)))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{ flexDirection: "row", alignItems: "center", gap: space(3), paddingVertical: space(1.5) }}
              >
                <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: on ? colors.brand : colors.line, backgroundColor: on ? colors.brand : colors.surface, alignItems: "center", justifyContent: "center" }}>
                  {on ? <Text style={{ color: colors.onBrand, fontFamily: fonts.sansBold }}>✓</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Body>{i.label}</Body>
                  <Body muted>{monthLabel(i.month)}</Body>
                </View>
                <Body bold>{money(i.amount)}</Body>
              </Pressable>
            );
          })}
          <Divider />
          <Row>
            <Body bold>Total</Body>
            <Body bold>{money(total)}</Body>
          </Row>
        </Card>
      ) : (
        <Card>
          <Label>1 · Amount</Label>
          <Body bold>{money(total)}</Body>
        </Card>
      )}

      <Card>
        <Label>2 · Where to pay</Label>
        {data.methods.length === 0 ? <Body muted>Ask your landlord how to pay, or pay in cash and send a photo of the receipt.</Body> : null}
        {data.methods.length > 1 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(2) }}>
            {data.methods.map((m) => {
              const on = m.id === method?.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setMethodId(m.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.pill, borderWidth: 1, borderColor: on ? colors.brand : colors.line, backgroundColor: on ? colors.brandSoft : colors.surface }}
                >
                  <Text style={{ fontFamily: fonts.sansMedium, color: colors.ink }}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {method ? (
          <View style={{ gap: space(2) }}>
            <Body bold>{method.label}</Body>
            <Body>{method.accountName}</Body>
            <Row>
              <Body bold style={{ fontSize: 18 }}>{method.accountNumber}</Body>
              <Button
                title={copied ? "Copied" : "Copy"}
                variant="secondary"
                onPress={async () => {
                  await Clipboard.setStringAsync(method.accountNumber);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              />
            </Row>
            {method.qrFileId ? (
              <Image
                source={{ uri: fileUrl(`/api/files/${method.qrFileId}`), headers: authHeaders() }}
                style={{ width: 240, height: 240, alignSelf: "center", borderRadius: radius.md, backgroundColor: colors.neutralSoft }}
                resizeMode="contain"
                accessibilityLabel={`${method.label} QR code`}
              />
            ) : null}
            {method.instructions ? <Body muted>{method.instructions}</Body> : null}
          </View>
        ) : null}
      </Card>

      <Card>
        <Label>3 · Proof of payment</Label>
        {proof ? <Image source={{ uri: proof.uri }} style={{ width: "100%", height: 280, borderRadius: radius.md }} resizeMode="contain" accessibilityLabel="Your proof of payment" /> : <Body muted>A screenshot or photo of your receipt.</Body>}
        <Row>
          <View style={{ flex: 1 }}>
            <Button title="Take photo" variant="secondary" onPress={() => choose("camera")} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Choose photo" variant="secondary" onPress={() => choose("library")} />
          </View>
        </Row>
      </Card>

      {sendError ? <Body style={{ color: colors.late }}>{sendError}</Body> : null}
      <Button title={`Send ${money(total)} payment`} onPress={submit} loading={sending} disabled={!proof || (items.length > 0 && paying.length === 0)} />
    </Screen>
  );
}
