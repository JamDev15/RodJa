"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, PenLine } from "lucide-react";
import { SignaturePad } from "@/components/signature-pad";
import { PdfPages } from "@/components/contracts/pdf-pages";

/**
 * Signing an uploaded PDF: draw a signature once, then tap "Sign this page"
 * under each page that needs it. The finished PDF carries the signature on
 * those pages; the server checks every required page was confirmed.
 */
export function PdfSignForm({
  token,
  defaultName,
  pageCount,
  signEveryPage,
}: {
  token: string;
  defaultName: string;
  pageCount: number;
  signEveryPage: boolean;
}) {
  const router = useRouter();
  const [signature, setSignature] = useState<string | null>(null);
  const [name, setName] = useState(defaultName);
  const [signed, setSigned] = useState<Set<number>>(new Set());
  const [agree, setAgree] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const required = useMemo(
    () => (signEveryPage ? Array.from({ length: pageCount }, (_, i) => i + 1) : [pageCount]),
    [pageCount, signEveryPage]
  );
  const done = required.filter((p) => signed.has(p)).length;
  const allDone = done === required.length;

  function signPage(p: number) {
    setError("");
    if (!signature) {
      setError("Draw your signature in the box above first.");
      document.getElementById("draw-signature")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSigned((s) => new Set(s).add(p));
  }

  function unsignPage(p: number) {
    setSigned((s) => {
      const n = new Set(s);
      n.delete(p);
      return n;
    });
  }

  function onSignature(sig: string | null) {
    setSignature(sig);
    // A new or cleared signature means pages must be signed again with it.
    setSigned(new Set());
  }

  async function submit() {
    setError("");
    if (!signature) return setError("Please draw your signature in the box.");
    if (name.trim().length < 2) return setError("Please type your full name.");
    if (!allDone) return setError(signEveryPage ? `Please sign every page (${done} of ${required.length} done).` : "Please sign the last page.");
    if (!agree) return setError("Please tick the box to agree to sign electronically.");
    setLoading(true);
    try {
      const res = await fetch(`/api/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature, signedName: name.trim(), agree, pagesSigned: required }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't sign. Please try again.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <section id="draw-signature" className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold">1. Draw your signature</h2>
        <p className="mt-1 text-sm text-gray-600">
          Then read each page below and tap <span className="font-medium">Sign this page</span> {signEveryPage ? "under every page" : "under the last page"}.
        </p>
        <div className="mt-4">
          <SignaturePad onChange={onSignature} light />
        </div>
        <label className="mt-4 block text-sm font-medium" htmlFor="signed-name">Your full name</label>
        <input
          id="signed-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-blue-500 focus:outline-none"
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">2. Read and sign {signEveryPage ? "each page" : "the last page"}</h2>
        <PdfPages
          url={`/api/sign/${token}/pdf?inline=1`}
          pageCount={pageCount}
          overlay={(p) =>
            signed.has(p) && signature ? (
              // Sits over the "Lessee (Tenant)" box TenantHub prints at the bottom right.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={signature} alt="" className="pointer-events-none absolute bottom-[3.5%] right-[3%] h-[3.3%] w-[30%] bg-white object-contain object-left" />
            ) : null
          }
          below={(p, total) =>
            required.includes(p) ? (
              signed.has(p) ? (
                <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
                  <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> Page {p} of {total} signed</span>
                  <button type="button" onClick={() => unsignPage(p)} className="text-xs underline">Undo</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => signPage(p)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-blue-600 bg-white px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                >
                  <PenLine className="h-4 w-4" /> Sign this page ({p} of {total})
                </button>
              )
            ) : (
              <p className="text-center text-xs text-gray-500">Page {p} of {total}</p>
            )
          }
        />
      </section>

      <section className="rounded-xl border border-blue-200 bg-white p-4 sm:p-5">
        <h2 className="text-lg font-semibold">3. Finish</h2>
        <label className="mt-2 flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          I have read this contract and agree that my electronic signature is the legal equivalent of my handwritten signature.
        </label>
      </section>

      {/* Compact so it doesn't hide the signature boxes at the bottom of each page. */}
      <div className="sticky bottom-0 -mx-4 border-t border-blue-200 bg-white/95 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex items-center gap-3">
          <p className="flex-1 text-sm font-medium">
            {allDone ? "All pages signed" : `${done} of ${required.length} page${required.length === 1 ? "" : "s"} signed`}
          </p>
          <button
            onClick={submit}
            disabled={loading}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Signing…" : "Finish & sign"}
          </button>
        </div>
      </div>
    </div>
  );
}
