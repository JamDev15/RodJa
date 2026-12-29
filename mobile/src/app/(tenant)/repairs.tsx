import { useState } from "react";
import { api } from "../../api";
import { useData } from "../../useData";
import { shortDate } from "../../format";
import { Body, Button, Card, Empty, ErrorBox, Field, Heading, Loading, Pill, Row, Screen, Segmented } from "../../ui";
import { colors } from "../../theme";

interface Repair { id: string; title: string; description: string; status: string; priority: string; createdAt: string }

const STATUS: Record<string, [string, "due" | "brand" | "paid" | "neutral"]> = {
  SUBMITTED: ["Sent", "due"],
  OPEN: ["Sent", "due"],
  ASSIGNED: ["Assigned", "brand"],
  IN_PROGRESS: ["Being fixed", "brand"],
  WAITING: ["Waiting", "due"],
  RESOLVED: ["Fixed", "paid"],
  COMPLETED: ["Fixed", "paid"],
  CLOSED: ["Closed", "neutral"],
  CANCELLED: ["Cancelled", "neutral"],
};
const statusOf = (raw: string) => STATUS[raw.toUpperCase().replace(/[\s-]/g, "_")] ?? [raw, "neutral" as const];

export default function Repairs() {
  const { data, error, loading, refreshing, refresh, reload } = useData<Repair[]>("/api/tenant/maintenance");
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setSendError(null);
    try {
      await api.post("/api/tenant/maintenance", { title: title.trim(), description: description.trim(), priority });
      setTitle("");
      setDescription("");
      setPriority("normal");
      setWriting(false);
      await reload();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Couldn't send");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent="repairs" sub="Tell your landlord about something that needs fixing.">Report</Heading>
      {writing ? (
        <Card>
          <Field label="What needs fixing?" value={title} onChangeText={setTitle} maxLength={120} placeholder="e.g. Leaking faucet in the CR" />
          <Field label="Details" value={description} onChangeText={setDescription} multiline maxLength={4000} />
          <Segmented
            options={[
              { value: "normal", label: "Normal" },
              { value: "high", label: "Soon" },
              { value: "urgent", label: "Urgent" },
            ]}
            value={priority}
            onChange={setPriority}
          />
          {sendError ? <Body style={{ color: colors.late }}>{sendError}</Body> : null}
          <Button title="Send report" onPress={send} loading={busy} disabled={!title.trim() || !description.trim()} />
          <Button title="Cancel" variant="secondary" onPress={() => setWriting(false)} />
        </Card>
      ) : (
        <Button title="Report a problem" onPress={() => setWriting(true)} />
      )}
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {data && data.length === 0 && !writing ? <Empty title="No repairs reported" /> : null}
      {data?.map((r) => {
        const [label, tone] = statusOf(r.status);
        return (
          <Card key={r.id}>
            <Row>
              <Body bold style={{ flex: 1 }}>{r.title}</Body>
              <Pill tone={tone}>{label}</Pill>
            </Row>
            <Body muted>{r.description}</Body>
            <Body muted>{shortDate(r.createdAt)}</Body>
          </Card>
        );
      })}
    </Screen>
  );
}
