import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { financialYearOf, todayIST } from "@/lib/domain/dates";
import { buildReport, isReportKey, REPORTS } from "@/lib/reports/catalog";
import { toCsv, toPdf, toXlsx } from "@/lib/reports/export";
import { COMPANY } from "@/config/company";
import type { Table } from "@/lib/reports/tables";

export const dynamic = "force-dynamic";

/**
 * GET /api/export?r=<report>&fy=<2026-27>&format=csv|xlsx|pdf
 * Excel exports every report for the year in one workbook (admins also get the audit trail).
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const r = req.nextUrl.searchParams.get("r") ?? "tb";
  const format = req.nextUrl.searchParams.get("format") ?? "csv";
  const fy = req.nextUrl.searchParams.get("fy") ?? financialYearOf(todayIST());
  if (!/^\d{4}-\d{2}$/.test(fy)) return NextResponse.json({ error: "Bad financial year" }, { status: 400 });
  if (!["csv", "xlsx", "pdf"].includes(format)) return NextResponse.json({ error: "Bad format" }, { status: 400 });

  const store = getStore();
  const snapshot = await store.snapshot();
  const audit = user.role === "admin" ? await store.listAudit(5000) : [];
  const stamp = `${fy}-${todayIST()}`;
  await store.audit({ actor: user.email, action: "export", recordId: `${r}:${format}`, detail: { fy, format }, at: new Date().toISOString() });

  if (format === "xlsx") {
    const tables: Table[] = REPORTS.filter((x) => x.key !== "audit" || user.role === "admin").map((x) =>
      buildReport(x.key, snapshot, fy, { audit, attachments: snapshot.attachments }),
    );
    return new NextResponse(new Uint8Array(toXlsx(tables)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${slug(COMPANY.appName)}-${stamp}.xlsx"`,
      },
    });
  }

  if (!isReportKey(r)) return NextResponse.json({ error: "Unknown report" }, { status: 400 });
  if (r === "audit" && user.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const table = buildReport(r, snapshot, fy, { audit, attachments: snapshot.attachments });

  if (format === "csv") {
    return new NextResponse(toCsv(table), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${slug(table.name)}-${stamp}.csv"` },
    });
  }
  return new NextResponse(Buffer.from(await toPdf(table)), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${slug(table.name)}-${stamp}.pdf"` },
  });
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
