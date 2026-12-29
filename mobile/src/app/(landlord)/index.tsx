import { router } from "expo-router";
import { View } from "react-native";
import { useData } from "../../useData";
import { money, monthLabel, shortDate } from "../../format";
import { Big, Body, Button, Card, Empty, ErrorBox, Heading, Label, Loading, Row, Screen, StatusPill } from "../../ui";
import { colors, space } from "../../theme";

interface Summary {
  accountName: string | null;
  ownerName: string | null;
  month: string;
  activeTenants: number;
  collected: { total: number; count: number };
  outstanding: { total: number; count: number };
  overdue: { total: number; count: number };
  waitingApproval: number;
  unreadMessages: number;
  openRepairs: number;
  rows: { tenantId: string; tenantName: string; unitLabel: string; amount: number; dueDate: string; status: string; daysOverdue: number }[];
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <Card style={{ flex: 1, minWidth: 150 }}>
      <Label>{label}</Label>
      <Big color={color}>{value}</Big>
      {sub ? <Body muted>{sub}</Body> : null}
    </Card>
  );
}

export default function LandlordHome() {
  const { data, error, loading, refreshing, refresh } = useData<Summary>("/api/mobile/summary");
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent={data ? monthLabel(data.month) : undefined} sub={data?.accountName ?? undefined}>
        Your
      </Heading>
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {data ? (
        <>
          {data.waitingApproval > 0 ? (
            <Card style={{ borderColor: colors.due, backgroundColor: colors.dueSoft }}>
              <Body bold>
                {data.waitingApproval} payment{data.waitingApproval === 1 ? "" : "s"} waiting for your review
              </Body>
              <Button title="Review payments" onPress={() => router.push("/(landlord)/approvals")} />
            </Card>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space(3) }}>
            <Stat label="Collected" value={money(data.collected.total)} sub={`${data.collected.count} payment${data.collected.count === 1 ? "" : "s"} this month`} color={colors.paid} />
            <Stat label="Still unpaid" value={money(data.outstanding.total)} sub={`${data.outstanding.count} tenant${data.outstanding.count === 1 ? "" : "s"}`} />
            <Stat label="Overdue" value={money(data.overdue.total)} sub={`${data.overdue.count} tenant${data.overdue.count === 1 ? "" : "s"}`} color={data.overdue.count ? colors.late : undefined} />
            <Stat label="Tenants" value={String(data.activeTenants)} sub={`${data.unreadMessages} unread · ${data.openRepairs} open repairs`} />
          </View>
          <Label>Who still owes</Label>
          {data.rows.length === 0 ? <Empty title="Everyone has paid" text="No unpaid rent or bills this month." /> : null}
          {data.rows.map((r) => (
            <Card key={r.tenantId}>
              <Row>
                <Body bold style={{ flex: 1 }}>{r.tenantName}</Body>
                <StatusPill status={r.status} />
              </Row>
              <Row>
                <Body muted>{r.unitLabel}</Body>
                <Body bold>{money(r.amount)}</Body>
              </Row>
              <Body muted>
                Due {shortDate(r.dueDate)}
                {r.daysOverdue > 0 ? ` · ${r.daysOverdue} day${r.daysOverdue === 1 ? "" : "s"} late` : ""}
              </Body>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
