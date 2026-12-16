import Link from "next/link";
import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { financialYearOf, todayIST } from "@/lib/domain/dates";
import { REPORTS, buildReport, isReportKey, type ReportKey } from "@/lib/reports/catalog";
import { Card } from "@/components/ui";
import { TableView } from "@/components/TableView";

export const dynamic = "force-dynamic";

const ADMIN_ONLY: ReportKey[] = ["audit"];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ r?: string; fy?: string }> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const snapshot = await getStore().snapshot();
  const fy = sp.fy ?? financialYearOf(todayIST());
  const fys = [...new Set([financialYearOf(todayIST()), ...snapshot.bills.map((b) => b.fy)])].sort().reverse();
  const key: ReportKey = sp.r && isReportKey(sp.r) ? sp.r : "tb";
  const available = REPORTS.filter((r) => isAdmin || !ADMIN_ONLY.includes(r.key));

  const audit = isAdmin && key === "audit" ? await getStore().listAudit(500) : [];
  const table = buildReport(key, snapshot, fy, { audit, attachments: snapshot.attachments });
  const exportHref = (format: "csv" | "xlsx" | "pdf") => `/api/export?r=${key}&fy=${fy}&format=${format}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Reports</h1>
          <p className="text-sm text-muted">
            Built from approved entries only. The GST summary is an accounting view, not a GST return.
          </p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <input type="hidden" name="r" value={key} />
          <label className="text-sm">
            <span className="mb-1 block text-muted">Financial year</span>
            <select name="fy" defaultValue={fy} className="rounded-md border border-control bg-card px-3 py-2 text-sm">
              {fys.map((f) => (
                <option key={f} value={f}>FY {f}</option>
              ))}
            </select>
          </label>
          <button className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white">Apply</button>
        </form>
      </header>

      <nav aria-label="Reports" className="flex flex-wrap gap-2">
        {available.map((r) => (
          <Link
            key={r.key}
            href={`/reports?r=${r.key}&fy=${fy}`}
            className={`rounded-full border px-3 py-1 text-sm ${r.key === key ? "border-accent bg-accent text-white" : "border-control bg-card"}`}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      <Card
        title={table.title}
        action={
          <div className="flex gap-2 text-sm">
            <a className="text-accent underline" href={exportHref("csv")}>CSV</a>
            <a className="text-accent underline" href={exportHref("xlsx")}>Excel</a>
            <a className="text-accent underline" href={exportHref("pdf")}>PDF</a>
          </div>
        }
      >
        <TableView table={table} />
      </Card>
    </div>
  );
}
