import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { api, authHeaders, fileUrl, photoPart } from "./api";
import { useData } from "./useData";
import { timeAgo } from "./format";
import { Body, Button, Card, Empty, ErrorBox, Field, Heading, Loading, Pill, Row, Screen } from "./ui";
import { colors, fonts, radius, space } from "./theme";

interface ThreadRow {
  id: string;
  subject: string;
  status: string;
  lastMessageAt: string;
  unread: boolean;
  tenantName: string | null;
  room: string | null;
}

interface ThreadDetail {
  thread: { id: string; subject: string; status: string };
  tenant: { name: string; unit: { unitNumber: string } } | null;
  messages: { id: string; senderRole: "TENANT" | "ADMIN"; senderName: string; body: string; createdAt: string; attachmentFileId: string | null }[];
}

/** `apiBase`: /api/tenant/messages or /api/operations/messages. `routeBase`: where a thread opens in the app. */
export function ThreadList({ apiBase, routeBase, viewer }: { apiBase: string; routeBase: string; viewer: "TENANT" | "ADMIN" }) {
  const { data, error, loading, refreshing, refresh } = useData<ThreadRow[]>(apiBase);
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Heading accent="Messages" sub={viewer === "TENANT" ? "Write to your landlord or property office." : "Conversations with your tenants."} />
      {viewer === "TENANT" ? <Button title="New message" onPress={() => router.push(`${routeBase}/new` as never)} /> : null}
      {error ? <ErrorBox message={error} onRetry={refresh} /> : null}
      {data && data.length === 0 ? <Empty title="No messages yet" text={viewer === "TENANT" ? "Start a conversation with the office." : "Tenants' messages will show here."} /> : null}
      {data?.map((t) => (
        <Card key={t.id} onPress={() => router.push(`${routeBase}/${t.id}` as never)}>
          <Row>
            <Text style={[s.subject, t.unread && { fontFamily: fonts.sansBold }]} numberOfLines={1}>
              {t.subject}
            </Text>
            {t.unread ? <Pill tone="brand">New</Pill> : null}
          </Row>
          <Row>
            <Body muted>{t.tenantName ? `${t.tenantName}${t.room ? ` · Room ${t.room}` : ""}` : t.status === "CLOSED" ? "Closed" : "Open"}</Body>
            <Body muted>{timeAgo(t.lastMessageAt)}</Body>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

async function pickPhoto(): Promise<ImagePicker.ImagePickerAsset | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
  return res.canceled ? null : res.assets[0] ?? null;
}

export function ThreadView({ id, apiBase, viewer }: { id: string; apiBase: string; viewer: "TENANT" | "ADMIN" }) {
  const { data, error, loading, reload } = useData<ThreadDetail>(`${apiBase}/${id}`);
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.append("body", body.trim());
      if (photo) form.append("file", photoPart(photo.uri, photo.mimeType, photo.fileName));
      await api.form(`${apiBase}/${id}`, form);
      setBody("");
      setPhoto(null);
      await reload();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Couldn't send");
    } finally {
      setSending(false);
    }
  }

  if (loading && !data) return <Loading />;
  if (error && !data) return <Screen><ErrorBox message={error} onRetry={reload} /></Screen>;
  if (!data) return null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Screen>
        <Heading sub={data.tenant ? `${data.tenant.name} · Room ${data.tenant.unit.unitNumber}` : undefined}>{data.thread.subject}</Heading>
        {data.messages.map((m) => {
          const mine = m.senderRole === viewer;
          return (
            <View key={m.id} style={[s.bubble, mine ? s.mine : s.theirs]}>
              <Text style={[s.sender, mine && { color: "#c9d6ee" }]}>
                {m.senderName} · {timeAgo(m.createdAt)}
              </Text>
              <Text style={[s.text, mine && { color: colors.onBrand }]}>{m.body}</Text>
              {m.attachmentFileId ? (
                <Image source={{ uri: fileUrl(`/api/files/${m.attachmentFileId}`), headers: authHeaders() }} style={s.attachment} resizeMode="cover" accessibilityLabel="Attached photo" />
              ) : null}
            </View>
          );
        })}
        <Card>
          <Field label="Reply" value={body} onChangeText={setBody} multiline maxLength={4000} placeholder="Write a message" />
          {photo ? <Image source={{ uri: photo.uri }} style={s.attachment} accessibilityLabel="Photo to send" /> : null}
          {sendError ? <Body style={{ color: colors.late }}>{sendError}</Body> : null}
          <Row>
            <View style={{ flex: 1 }}>
              <Button title={photo ? "Remove photo" : "Add photo"} variant="secondary" onPress={async () => setPhoto(photo ? null : await pickPhoto())} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Send" onPress={send} loading={sending} disabled={!body.trim()} />
            </View>
          </Row>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

export function NewThread({ apiBase, routeBase }: { apiBase: string; routeBase: string }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("subject", subject.trim());
      form.append("body", body.trim());
      const t = await api.form<{ id: string }>(apiBase, form);
      router.replace(`${routeBase}/${t.id}` as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Heading accent="message">New</Heading>
      <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={120} placeholder="e.g. Water bill question" />
      <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={4000} />
      {error ? <Body style={{ color: colors.late }}>{error}</Body> : null}
      <Button title="Send" onPress={send} loading={busy} disabled={!subject.trim() || !body.trim()} />
    </Screen>
  );
}

const s = StyleSheet.create({
  subject: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 16, color: colors.ink },
  bubble: { borderRadius: radius.lg, padding: space(3), maxWidth: "88%", gap: space(1) },
  mine: { backgroundColor: colors.brand, alignSelf: "flex-end" },
  theirs: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignSelf: "flex-start" },
  sender: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.muted },
  text: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink, lineHeight: 21 },
  attachment: { width: 220, height: 220, borderRadius: radius.md, backgroundColor: colors.neutralSoft },
});
