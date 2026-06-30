export default function Pagination({
  page = 1,
  totalPages = 1,
  total = 0,
  limit = 10,
  onPageChange,
  onLimitChange,
}) {
  const pages = [];
  const maxVisible = 5;
  let start = Math.max(1, page - Math.floor(maxVisible / 2));
  let end = Math.min(totalPages, start + maxVisible - 1);

  if (end - start + 1 < maxVisible) {
    start = Math.max(1, end - maxVisible + 1);
  }

  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }

  const startRow = total === 0 ? 0 : (page - 1) * limit + 1;
  const endRow = total === 0 ? 0 : Math.min(page * limit, total);

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#d9eef2] bg-white px-3 py-3 text-sm shadow-[0_4px_12px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Rows
        </label>
        <select
          className="w-auto rounded-lg border border-[#cbe9ef] bg-[#f8fdfe] px-2.5 py-1.5 text-sm font-semibold text-slate-700 outline-none focus:border-[#0097b2] focus:ring-2 focus:ring-[#0097b2]/20"
          value={limit}
          onChange={(e) => onLimitChange?.(Number(e.target.value))}
        >
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
        </select>
        <span className="text-sm text-slate-600">
          Showing {startRow} to {endRow} of {total}
        </span>
      </div>

      <div className="flex flex-wrap justify-center gap-1 sm:justify-end">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange?.(page - 1)}
          className="min-h-[2.2rem] min-w-[2.2rem] rounded-lg border border-[#cbe9ef] bg-white px-3 py-1.5 text-slate-700 hover:bg-[#eef9fb] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {"<"}
        </button>

        {start > 1 ? (
          <>
            <button
              type="button"
              onClick={() => onPageChange?.(1)}
              className="min-h-[2.2rem] min-w-[2.2rem] rounded-lg border border-[#cbe9ef] bg-white px-3 py-1.5 text-slate-700 hover:bg-[#eef9fb]"
            >
              1
            </button>
            {start > 2 ? <span className="px-1 py-1.5 text-slate-500">...</span> : null}
          </>
        ) : null}

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange?.(p)}
            className={`min-h-[2.2rem] min-w-[2.2rem] rounded-lg border px-3 py-1.5 ${
              p === page
                ? "border-[#0097b2] bg-[#e8f7fa] font-semibold text-[#007f97]"
                : "border-[#cbe9ef] bg-white text-slate-700 hover:bg-[#eef9fb]"
            }`}
          >
            {p}
          </button>
        ))}

        {end < totalPages ? (
          <>
            {end < totalPages - 1 ? <span className="px-1 py-1.5 text-slate-500">...</span> : null}
            <button
              type="button"
              onClick={() => onPageChange?.(totalPages)}
              className="min-h-[2.2rem] min-w-[2.2rem] rounded-lg border border-[#cbe9ef] bg-white px-3 py-1.5 text-slate-700 hover:bg-[#eef9fb]"
            >
              {totalPages}
            </button>
          </>
        ) : null}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange?.(page + 1)}
          className="min-h-[2.2rem] min-w-[2.2rem] rounded-lg border border-[#cbe9ef] bg-white px-3 py-1.5 text-slate-700 hover:bg-[#eef9fb] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {">"}
        </button>
      </div>
    </div>
  );
}
