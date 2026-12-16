import type { DataSnapshot } from "@/lib/domain/types";
import { todayIST } from "@/lib/domain/dates";
import {
  allTransactionsTable,
  auditTable,
  balanceSheetTable,
  evidenceIndexTable,
  expenseRegisterTable,
  gstTable,
  paymentRegisterTable,
  pendingApprovalsTable,
  profitAndLossTable,
  receivablesTable,
  registerTable,
  trialBalanceTable,
  type Table,
} from "./tables";
import type { AuditRow, Attachment } from "@/lib/domain/types";

export const REPORTS = [
  { key: "tb", label: "Trial balance" },
  { key: "pl", label: "Profit and loss" },
  { key: "bs", label: "Balance sheet" },
  { key: "gst", label: "GST summary" },
  { key: "ar", label: "Receivables ageing" },
  { key: "all", label: "All transactions" },
  { key: "sales", label: "Sales register" },
  { key: "purchases", label: "Purchase register" },
  { key: "receipts", label: "Receipt register" },
  { key: "payments", label: "Payment register" },
  { key: "expenses", label: "Expense register" },
  { key: "pending", label: "Pending approvals" },
  { key: "evidence", label: "Evidence index" },
  { key: "audit", label: "Audit trail" },
] as const;

export type ReportKey = (typeof REPORTS)[number]["key"];

/** Builds the table for one report. Audit rows are passed in because they are read separately. */
export function buildReport(
  key: ReportKey,
  snapshot: DataSnapshot,
  fy: string,
  extras: { audit?: AuditRow[]; attachments?: Attachment[] } = {},
): Table {
  const today = todayIST();
  switch (key) {
    case "tb": return trialBalanceTable(snapshot, fy);
    case "pl": return profitAndLossTable(snapshot, fy);
    case "bs": return balanceSheetTable(snapshot);
    case "gst": return gstTable(snapshot, fy);
    case "ar": return receivablesTable(snapshot, today);
    case "all": return allTransactionsTable(snapshot, fy);
    case "sales": return registerTable(snapshot, fy, "sales");
    case "purchases": return registerTable(snapshot, fy, "purchases");
    case "receipts": return paymentRegisterTable(snapshot, fy, "receipt");
    case "payments": return paymentRegisterTable(snapshot, fy, "payment");
    case "expenses": return expenseRegisterTable(snapshot, fy);
    case "pending": return pendingApprovalsTable(snapshot);
    case "evidence": return evidenceIndexTable(snapshot, extras.attachments ?? snapshot.attachments);
    case "audit": return auditTable(extras.audit ?? []);
  }
}

export function isReportKey(v: string): v is ReportKey {
  return REPORTS.some((r) => r.key === v);
}
