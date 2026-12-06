export function UtilityHistoryDownloads({ propertyId, utility }: { propertyId: string; utility: "electric" | "water" }) {
  const url = `/api/collections/utility-history?propertyId=${encodeURIComponent(propertyId)}&utility=${utility}`;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Download all months">
      <a className="rounded-lg border border-th-line px-3 py-2 text-sm text-th-accent hover:bg-th-raised" href={`${url}&format=csv`}>Download CSV</a>
      <a className="rounded-lg border border-th-line px-3 py-2 text-sm text-th-accent hover:bg-th-raised" href={`${url}&format=xlsx`}>Download Excel</a>
    </div>
  );
}

export function utilityHistoryPage(value?: string) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1;
}

export function UtilityHistoryPagination({ page, hasOlder, href }: {
  page: number;
  hasOlder: boolean;
  href: (page: number) => string;
}) {
  if (page === 1 && !hasOlder) return null;
  return (
    <nav aria-label="Saved history pages" className="flex flex-wrap items-center gap-3 text-sm text-th-muted">
      {page > 1 && <a href={href(page - 1)} className="text-th-accent underline">Newer entries</a>}
      <span>Page {page}</span>
      {hasOlder && <a href={href(page + 1)} className="text-th-accent underline">Older entries</a>}
    </nav>
  );
}
