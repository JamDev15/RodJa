import { router } from "expo-router";
import { useAuth } from "../../auth";
import { useData } from "../../useData";
import type { PaymentInfo } from "../../billing";
import { methodName, money, monthLabel, shortDate } from "../../format";
import { Big, Body, Button, Card, Divider, Empty, ErrorBox, Heading, Label, Loading, Row, Screen, StatusPill } from "../../ui";
import { colors } from "../../theme";

export default function TenantBills() {
  const { session } = useAuth();
  const { data, error, loading, refreshing, refresh } = useData<PaymentInfo>("/api/tenant/payment-info");
  if (loading && !data) return <Loading />;

  const open = (data?.bills ?? []).flatMap((b) => b.items.filter((i) => !i.waiting));
  const owed = data?.bills.length ? open.reduce((s, i) => s + i.amount, 0) : data?.state === "owed" ? data.rentAmount : 0;
  const first = session?.user.name?.split(" ")[0];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent={first ? `${first}.` : undefined} sub="Your rent and bills">Hi</Heading>
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {data ? (
        <Card>
          <Row>
            <Label>To pay now</Label>
            <StatusPill status={data.state} />
          </Row>
          <Big color={owed > 0 ? colors.ink : colors.paid}>{money(owed)}</Big>
          {data.state === "waiting" ? <Body muted>Your payment was sent. Your landlord will check it soon.</Body> : null}
          {data.state === "paid" ? <Body muted>You’re all paid up. Thank you!</Body> : null}
          {data.canSubmit && owed > 0 ? <Button title="Pay and send proof" onPress={() => router.push("/(tenant)/pay")} /> : null}
        </Card>
      ) : null}

      {data?.bills.map((b) => (
        <Card key={b.ledgerId}>
          <Row>
            <Body bold>{monthLabel(b.month) || b.month}</Body>
            {b.dueDate ? <Body muted>Due {shortDate(b.dueDate)}</Body> : null}
          </Row>
          {b.items.map((i) => (
            <Row key={i.kind}>
              <Body>{i.label}</Body>
              <Row style={{ gap: 8 }}>
                {i.waiting ? <StatusPill status="waiting" /> : null}
                <Body bold>{money(i.amount)}</Body>
              </Row>
            </Row>
          ))}
          {b.paid.map((p) => (
            <Row key={`paid-${p.label}`}>
              <Body muted>{p.label} (paid)</Body>
              <Body muted>{money(p.amount)}</Body>
            </Row>
          ))}
          <Divider />
          <Row>
            <Body bold>Total</Body>
            <Body bold>{money(b.total)}</Body>
          </Row>
        </Card>
      ))}

      {data && data.bills.length === 0 && data.state !== "owed" ? <Empty title="No unpaid bills" text="New bills from your landlord will show here." /> : null}

      {data?.recent.length ? (
        <Card>
          <Label>Recent payments</Label>
          {data.recent.map((p) => (
            <Row key={p.id} style={{ paddingVertical: 4 }}>
              <Body>
                {monthLabel(p.month)} · {methodName(p.method)}
                {p.rejectedReason ? `\nReason: ${p.rejectedReason}` : ""}
              </Body>
              <StatusPill status={p.status} />
            </Row>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
