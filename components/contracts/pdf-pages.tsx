"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

/** Loads pdf.js once, only on pages that show a PDF. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

/**
 * Shows the pages of a PDF as images, one under the other, sized to the
 * screen. Works on phones, where an embedded PDF viewer usually doesn't.
 *
 * `pageCount` limits how many pages are shown (e.g. to skip the audit page
 * TenantHub adds at the end). `below` renders under each page; `overlay`
 * on top of it, positioned over the page image.
 */
export function PdfPages({
  url,
  pageCount,
  below,
  overlay,
}: {
  url: string;
  pageCount?: number;
  below?: (page: number, total: number) => ReactNode;
  overlay?: (page: number, total: number) => ReactNode;
}) {
  const [images, setImages] = useState<{ src: string; w: number; h: number }[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    // Remount (change `key`) to show a different PDF.
    cancelled.current = false;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ url, isEvalSupported: false, withCredentials: true }).promise;
        const n = Math.min(doc.numPages, pageCount ?? doc.numPages);
        if (cancelled.current) return;
        setTotal(n);
        for (let i = 1; i <= n; i++) {
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          // Render sharp enough for a phone screen, without huge images.
          const scale = Math.min(2, 1400 / base.width);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const src = canvas.toDataURL("image/jpeg", 0.85);
          if (cancelled.current) return;
          setImages((prev) => [...prev, { src, w: canvas.width, h: canvas.height }]);
        }
        void doc.destroy();
      } catch (err) {
        console.error("[pdf] could not show PDF", err);
        if (!cancelled.current) setError("This PDF couldn't be shown here.");
      }
    })();
    return () => {
      cancelled.current = true;
    };
  }, [url, pageCount]);

  if (error) {
    return (
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
        {error}{" "}
        <a href={url} target="_blank" rel="noreferrer" className="font-medium underline">Open the PDF</a> to read it.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {images.map((img, i) => (
        <figure key={i} className="space-y-2">
          <div className="relative overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.src} width={img.w} height={img.h} alt={`Page ${i + 1}`} className="block h-auto w-full" />
            {overlay?.(i + 1, total ?? images.length)}
          </div>
          {below?.(i + 1, total ?? images.length)}
        </figure>
      ))}
      {(total === null || images.length < total) && (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          {total === null ? "Opening the PDF…" : `Loading page ${images.length + 1} of ${total}…`}
        </p>
      )}
    </div>
  );
}
