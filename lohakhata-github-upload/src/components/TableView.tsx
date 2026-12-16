import type { Table } from "@/lib/reports/tables";

/** Renders a report table. Amount columns are right-aligned with Indian grouping. */
export function TableView({ table }: { table: Table }) {
  const fmt = (v: string | number, isAmount: boolean) => {
    if (typeof v === "number" && isAmount) return v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return String(v);
  };
  const amountCols = new Set(table.amountColumns ?? []);
  if (table.rows.length === 0) return <p className="rounded-md border border-dashed border-control/60 p-4 text-sm text-muted">Nothing to show for this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-muted">
          <tr>
            {table.headers.map((h, i) => (
              <th key={h} className={`py-2 pr-3 ${amountCols.has(i) ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-subtle">
          {table.rows.map((row, r) => {
            const isTotal = String(row[0]).toLowerCase().includes("total") || String(row[0]).toLowerCase().includes("net profit");
            return (
              <tr key={r} className={isTotal ? "font-semibold" : ""}>
                {row.map((cell, c) => (
                  <td key={c} className={`py-2 pr-3 ${amountCols.has(c) ? "text-right tabular-nums" : ""}`}>
                    {fmt(cell, amountCols.has(c))}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
