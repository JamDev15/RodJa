import { useState } from "react";
import { Alert, Image, Linking } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, API_URL, authHeaders, fileUrl } from "../../../api";
import type { PaymentRow } from "../../../payments";
import { useData } from "../../../useData";
import { methodName, money, monthLabel, shortDate } from "../../../format";
import { Body, Button, Card, Divider, ErrorBox, Field, Heading, Label, Loading, Row, Screen, StatusPill } from "../../../ui";
import { colors, radius } from "../../../theme";

export default function ReviewPayment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useData<PaymentRow[]>(`/api/mobile/payments?id=${encodeURIComponent(String(id))}`);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const p = data?.[0];

  async function decide(action: "approve" | "reject") {
    setBusy(action);
    setActionError(null);
    try {
      await api.patch(`/api/payments/${p!.id}`, action === "approve" ? { action } : { action, rejectedReason: reason.trim() || null });
      router.back();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Couldn't save");
      await reload();
    } finally {
      setBusy(null);
    }
  }

  function confirmApprove() {
    Alert.alert("Approve this payment?", `${money(p!.amount)} from ${p!.tenant.name}. Their bills will be marked paid and they'll get a receipt if you turned receipts on.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Approve", onPress: () => void decide("approve") },
    ]);
  }

  if (loading && !data) return <Loading />;
  if (error && !data) return <Screen><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (!p) return <Screen><ErrorBox message="This payment wasn't found." /></Screen>;

  const isPdf = !!p.proofUrl && p.proofUrl.includes("?pdf");
  const waiting = p.status === "submitted";

  return (
    <Screen>
      <Heading sub={`${p.tenant.property} · Room ${p.tenant.room}`}>{p.tenant.name}</Heading>
      <Card>
        <Row>
          <Label>{monthLabel(p.month)}</Label>
          <StatusPill status={p.status === "pending" && p.rejectedReason ? "rejected" : p.status} />
        </Row>
        {p.lines.map((l) => (
          <Row key={l.kind}>
            <Body>{l.label}</Body>
            <Body bold>{money(l.amount)}</Body>
          </Row>
        ))}
        <Divider />
        <Row>
          <Body bold>Total</Body>
          <Body bold>{money(p.amount)}</Body>
        </Row>
        <Body muted>
          {methodName(p.method)} · sent {shortDate(p.createdAt)}
        </Body>
        {p.notes ? <Body>Note: {p.notes}</Body> : null}
        {p.rejectedReason ? <Body style={{ color: colors.late }}>Sent back: {p.rejectedReason}</Body> : null}
      </Card>

      <Card>
        <Label>Proof of payment</Label>
        {!p.proofUrl ? <Body muted>No proof was attached.</Body> : null}
        {p.proofUrl && !isPdf ? (
          <Image
            source={{ uri: fileUrl(p.proofUrl), headers: authHeaders() }}
            style={{ width: "100%", height: 420, borderRadius: radius.md, backgroundColor: colors.neutralSoft }}
            resizeMode="contain"
            accessibilityLabel={`Proof of payment from ${p.tenant.name}`}
          />
        ) : null}
        {isPdf ? (
          <>
            <Body muted>The proof is a PDF. Open Payments on the website to view it.</Body>
            <Button title="Open on the website" variant="secondary" onPress={() => Linking.openURL(`${API_URL}/dashboard/payments`)} />
          </>
        ) : null}
      </Card>

      {actionError ? <Body style={{ color: colors.late }}>{actionError}</Body> : null}

      {waiting && !rejecting ? (
        <>
          <Button title="Approve payment" onPress={confirmApprove} loading={busy === "approve"} />
          <Button title="Send back to tenant" variant="danger" onPress={() => setRejecting(true)} />
        </>
      ) : null}
      {waiting && rejecting ? (
        <Card>
          <Field label="Why isn't it accepted?" value={reason} onChangeText={setReason} multiline maxLength={1000} placeholder="e.g. The amount doesn't match, please send the full receipt." hint="The tenant sees this reason and can send a new proof." />
          <Button title="Send back" variant="danger" onPress={() => void decide("reject")} loading={busy === "reject"} />
          <Button title="Cancel" variant="secondary" onPress={() => setRejecting(false)} />
        </Card>
      ) : null}
    </Screen>
  );
}
