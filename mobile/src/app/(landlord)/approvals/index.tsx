import { useState } from "react";
import { router } from "expo-router";
import type { PaymentRow } from "../../../payments";
import { useData } from "../../../useData";
import { methodName, money, monthLabel, timeAgo } from "../../../format";
import { Body, Card, Empty, ErrorBox, Heading, Loading, Row, Screen, Segmented, StatusPill } from "../../../ui";

export default function Approvals() {
  const [view, setView] = useState<"submitted" | "all">("submitted");
  const { data, error, loading, refreshing, refresh } = useData<PaymentRow[]>(`/api/mobile/payments?status=${view}`);
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent="payments" sub="Check each proof, then approve or send it back.">Tenant</Heading>
      <Segmented
        options={[
          { value: "submitted", label: "To review" },
          { value: "all", label: "All recent" },
        ]}
        value={view}
        onChange={setView}
      />
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {loading && !data ? <Loading /> : null}
      {data && data.length === 0 ? <Empty title={view === "submitted" ? "Nothing to review" : "No payments yet"} text={view === "submitted" ? "New proofs from tenants will show here." : undefined} /> : null}
      {data?.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/(landlord)/approvals/${p.id}`)}>
          <Row>
            <Body bold style={{ flex: 1 }}>{p.tenant.name}</Body>
            <StatusPill status={p.status === "pending" && p.rejectedReason ? "rejected" : p.status} />
          </Row>
          <Row>
            <Body muted>
              {p.tenant.property} · Room {p.tenant.room}
            </Body>
            <Body bold>{money(p.amount)}</Body>
          </Row>
          <Body muted>
            {monthLabel(p.month)} · {methodName(p.method)} · {timeAgo(p.createdAt)}
          </Body>
        </Card>
      ))}
    </Screen>
  );
}
