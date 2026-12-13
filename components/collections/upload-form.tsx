"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";

const input = "w-full rounded-lg border border-th-line bg-th-surface px-3 py-2 text-base sm:text-sm text-th-ink focus:border-th-accent focus:outline-none";

export interface UploadField {
  name: string;
  label: string;
  type: "text" | "date" | "number";
  required?: boolean;
  defaultValue?: string;
  inputMode?: "decimal" | "numeric";
}

/**
 * Small multipart form: a required file plus a few fields, posted as
 * FormData. Used for deposit slips and meter photos.
 */
export function UploadForm({
  url, fileField, fileLabel, fields = [], hidden = {}, submitLabel, toggleLabel, successMessage, accept = "image/jpeg,image/png,image/webp,application/pdf", capture, large,
}: {
  url: string;
  fileField: string;
  fileLabel: string;
  fields?: UploadField[];
  hidden?: Record<string, string>;
  submitLabel: string;
  toggleLabel?: string;
  successMessage?: string;
  accept?: string;
  /** Open the phone camera directly. */
  capture?: "environment";
  /** Big text and buttons (caretaker phone screens). */
  large?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!toggleLabel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    for (const [k, v] of Object.entries(hidden)) form.set(k, v);
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Something went wrong");
      if (successMessage) toast({ title: successMessage, variant: "success" });
      (e.target as HTMLFormElement).reset();
      if (toggleLabel) setOpen(false);
      router.refresh();
    } catch {
      setError("Network error — please try again");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <Button type="button" variant="outline" size={large ? "default" : "sm"} onClick={() => setOpen(true)}>{toggleLabel}</Button>;
  return (
    <form onSubmit={submit} className={`space-y-3 rounded-lg border border-th-line bg-th-surface p-3 ${large ? "text-lg" : ""}`}>
      {fields.map((f) => (
        <label key={f.name} className={`block ${large ? "text-base" : "text-xs"} text-th-muted`}>
          {f.label}{f.required ? " *" : ""}
          <input name={f.name} type={f.type === "number" ? "text" : f.type} inputMode={f.inputMode} required={f.required} defaultValue={f.defaultValue} className={`${input} ${large ? "py-3 text-2xl font-semibold" : ""}`} />
        </label>
      ))}
      <label className={`block ${large ? "text-base" : "text-xs"} text-th-muted`}>
        {fileLabel} *
        <input name={fileField} type="file" required accept={accept} capture={capture} className="mt-1 block w-full text-sm text-th-ink file:mr-3 file:rounded-lg file:border-0 file:bg-th-raised file:px-3 file:py-2 file:text-th-ink" />
      </label>
      {error && <p className="text-sm text-th-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} size={large ? "lg" : "sm"} className={large ? "w-full text-lg" : ""}>{busy ? "…" : submitLabel}</Button>
        {toggleLabel && <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>}
      </div>
    </form>
  );
}
