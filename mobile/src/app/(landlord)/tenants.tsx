import { useMemo, useState } from "react";
import { Linking, View } from "react-native";
import { useData } from "../../useData";
import { money } from "../../format";
import { Body, Button, Card, Empty, ErrorBox, Field, Heading, Loading, Row, Screen } from "../../ui";
import { space } from "../../theme";

interface TenantRow { id: string; name: string; phone: string; email: string | null; dueDay: number; room: string; rent: number; property: string }

export default function Tenants() {
  const { data, error, loading, refreshing, refresh } = useData<TenantRow[]>("/api/mobile/tenants");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return data ?? [];
    return (data ?? []).filter((t) => {
      const text = `${t.name} ${t.phone} ${t.room} room ${t.room} ${t.property}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [data, q]);

  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent="tenants" sub={data ? `${data.length} living in your rooms` : undefined}>Your</Heading>
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Name, room or phone" autoCorrect={false} />
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {data && shown.length === 0 ? <Empty title={q ? "No match" : "No tenants yet"} text={q ? undefined : "Add tenants on the TenantHub website."} /> : null}
      {shown.map((t) => (
        <Card key={t.id}>
          <Row>
            <Body bold style={{ flex: 1 }}>{t.name}</Body>
            <Body bold>{money(t.rent)}</Body>
          </Row>
          <Body muted>
            {t.property} · Room {t.room} · due every {t.dueDay}
            {ordinal(t.dueDay)}
          </Body>
          <View style={{ flexDirection: "row", gap: space(2) }}>
            <View style={{ flex: 1 }}>
              <Button title="Call" variant="secondary" onPress={() => Linking.openURL(`tel:${t.phone}`)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Text" variant="secondary" onPress={() => Linking.openURL(`sms:${t.phone}`)} />
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

function ordinal(n: number) {
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10] ?? "th";
}
