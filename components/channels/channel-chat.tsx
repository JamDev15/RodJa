"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Paperclip, Repeat, Send, Trash2, X } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export interface ChatMessage {
  id: string;
  senderRole: string;
  senderId: string;
  senderName: string;
  body: string;
  attachmentFileId: string | null;
  source: string;
  sentAt: string;
}

const POLL_MS = 8000;

function timeLabel(iso: string) {
  const d = new Date(iso);
  const sameDay = new Date().toDateString() === d.toDateString();
  return new Intl.DateTimeFormat("en-PH", sameDay ? { timeStyle: "short", timeZone: "Asia/Manila" } : { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(d);
}

/** Group chat: messages, live updates while open, and the message box. */
export function ChannelChat({
  channelId,
  viewer,
  viewerId,
  initial,
  canPost,
  readOnlyNote,
  onScheduled,
}: {
  channelId: string;
  viewer: "ADMIN" | "TENANT";
  /** tenant id (tenant) or user id (office), to mark "mine". */
  viewerId: string;
  initial: ChatMessage[];
  canPost: boolean;
  readOnlyNote?: string;
  onScheduled?: () => void;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [sendAt, setSendAt] = useState("");
  const [emailMembers, setEmailMembers] = useState(false);
  const [sending, setSending] = useState(false);
  const listEnd = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const latest = useRef<string>(initial.at(-1)?.sentAt ?? new Date(0).toISOString());

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const add = incoming.filter((m) => !seen.has(m.id));
      if (add.length === 0) return prev;
      return [...prev, ...add].sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    });
    const last = incoming.at(-1)!.sentAt;
    if (last > latest.current) latest.current = last;
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/channels/${channelId}?after=${encodeURIComponent(latest.current)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      merge(data.messages ?? []);
    } catch {
      // Offline for a moment; the next poll catches up.
    }
  }, [channelId, merge]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [poll]);

  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.set("body", body.trim());
      if (file) fd.set("file", file);
      if (viewer === "ADMIN") {
        if (scheduleOpen && sendAt) fd.set("sendAt", new Date(sendAt).toISOString());
        if (emailMembers) fd.set("emailMembers", "true");
      }
      const res = await fetch(`/api/channels/${channelId}/messages`, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't send");
      setBody("");
      setFile(null);
      setEmailMembers(false);
      if (data.scheduled) {
        toast({ title: "Scheduled", description: `It will be posted ${timeLabel(data.sentAt)}.`, variant: "success" });
        setScheduleOpen(false);
        setSendAt("");
        onScheduled?.();
        router.refresh(); // updates the "Scheduled" list beside the chat
      } else {
        await poll();
      }
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't send", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this message for everyone?")) return;
    const res = await fetch(`/api/channels/${channelId}/messages/${id}`, { method: "DELETE" });
    if (res.ok) setMessages((prev) => prev.filter((m) => m.id !== id));
    else toast({ title: "Couldn't delete", variant: "destructive" });
  }

  const isMine = (m: ChatMessage) => m.senderRole === viewer && m.senderId === viewerId;

  return (
    <div className="flex min-h-0 flex-col rounded-xl border border-th-line bg-th-surface">
      <ol className="min-h-[320px] flex-1 space-y-3 overflow-y-auto p-3 sm:p-4" style={{ maxHeight: "calc(100dvh - 300px)" }} aria-live="polite">
        {messages.length === 0 && <li className="py-10 text-center text-sm text-th-muted">No messages yet. Say hello 👋</li>}
        {messages.map((m) => {
          const mine = isMine(m);
          const office = m.senderRole === "ADMIN";
          const canDelete = viewer === "ADMIN" || mine;
          return (
            <li key={m.id} className={`group flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${mine ? "bg-th-brand text-th-on-brand" : office ? "border border-th-accent/30 bg-th-brand-soft text-th-ink" : "border border-th-line bg-th-raised text-th-ink"}`}>
                <p className={`flex items-center gap-1.5 text-xs ${mine ? "opacity-80" : "text-th-muted"}`}>
                  <span className="font-medium">{mine ? "You" : m.senderName}</span>
                  {office && !mine && <span className="rounded bg-th-brand/10 px-1 text-[10px] font-semibold uppercase text-th-brand">Office</span>}
                  {m.source === "AUTOMATIC" && <span className="inline-flex items-center gap-0.5"><Repeat className="h-3 w-3" />auto</span>}
                  <span>· {timeLabel(m.sentAt)}</span>
                  {canDelete && (
                    <button type="button" onClick={() => remove(m.id)} className="ml-1 opacity-60 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100" aria-label="Delete message">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{m.body}</p>
                {m.attachmentFileId && (
                  <a href={`/api/files/${m.attachmentFileId}`} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-flex items-center gap-1 text-xs font-medium underline-offset-2 hover:underline ${mine ? "text-th-on-brand" : "text-th-accent"}`}>
                    <Paperclip className="h-3 w-3" /> Attachment
                  </a>
                )}
              </div>
            </li>
          );
        })}
        <div ref={listEnd} />
      </ol>

      {canPost ? (
        <div className="space-y-2 border-t border-th-line p-3">
          {viewer === "ADMIN" && scheduleOpen && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-th-raised p-2 text-sm">
              <CalendarClock className="h-4 w-4 text-th-muted" />
              <label htmlFor="send-at" className="text-th-muted">Post on</label>
              <input id="send-at" type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} className="rounded-md border border-th-line bg-th-surface px-2 py-1 text-th-ink" />
              <button type="button" onClick={() => { setScheduleOpen(false); setSendAt(""); }} className="ml-auto text-th-muted hover:text-th-ink" aria-label="Don't schedule"><X className="h-4 w-4" /></button>
            </div>
          )}
          {file && (
            <p className="flex items-center gap-2 text-xs text-th-muted">
              <Paperclip className="h-3 w-3" />{file.name}
              <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment"><X className="h-3 w-3" /></button>
            </p>
          )}
          <div className="flex items-end gap-2">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={2}
              maxLength={4000}
              placeholder="Write a message…"
              aria-label="Message"
              className="min-h-[44px] flex-1 resize-y rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base text-th-ink focus:border-th-accent focus:outline-none sm:text-sm"
            />
            <input ref={fileInput} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <button type="button" onClick={() => fileInput.current?.click()} className="flex h-11 w-11 items-center justify-center rounded-lg border border-th-line text-th-muted hover:text-th-ink" aria-label="Attach a photo or PDF">
              <Paperclip className="h-4 w-4" />
            </button>
            <button type="button" onClick={send} disabled={sending || !body.trim() || (scheduleOpen && !sendAt)} className="flex h-11 items-center gap-1.5 rounded-lg bg-th-brand px-4 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover disabled:opacity-50">
              {scheduleOpen && sendAt ? <CalendarClock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">{sending ? "Sending…" : scheduleOpen && sendAt ? "Schedule" : "Send"}</span>
            </button>
          </div>
          {viewer === "ADMIN" && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-th-muted">
              {!scheduleOpen && (
                <button type="button" onClick={() => setScheduleOpen(true)} className="inline-flex items-center gap-1 hover:text-th-ink">
                  <CalendarClock className="h-3.5 w-3.5" /> Schedule for later
                </button>
              )}
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={emailMembers} onChange={(e) => setEmailMembers(e.target.checked)} />
                Also email everyone
              </label>
            </div>
          )}
        </div>
      ) : (
        <p className="border-t border-th-line p-3 text-center text-xs text-th-muted">{readOnlyNote ?? "Only the office can post in this channel."}</p>
      )}
    </div>
  );
}

/** Round channel photo, or the first letter of its name. */
export function ChannelAvatar({ name, photoFileId, size = 40 }: { name: string; photoFileId: string | null; size?: number }) {
  const style = { width: size, height: size };
  if (photoFileId) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/files/${photoFileId}`} alt="" style={style} className="shrink-0 rounded-full border border-th-line object-cover" />;
  }
  return (
    <div style={style} className="flex shrink-0 items-center justify-center rounded-full bg-th-brand font-semibold text-th-on-brand">
      {name.trim()[0]?.toUpperCase() ?? "#"}
    </div>
  );
}
