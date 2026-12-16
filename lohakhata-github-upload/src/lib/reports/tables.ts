import type { DataSnapshot, AuditRow, Attachment } from "@/lib/domain/types";
import { booked, profitAndLoss, balanceSheet, gstSummary, openItemsByParty, ageingBuckets } from "@/lib/domain/reports";
import { trialBalance } from "@/lib/domain/ledger";
import { buildJournal } from "@/lib/domain/reports";
import { ITC_STATUS_LABEL } from "@/lib/domain/itc";
import { COMPANY } from "@/config/company";
import { todayIST } from "@/lib/domain/dates";

export type Cell = string | number;

export interface Table {
  name: string; // sheet name, also used for file names; max 31 chars
  title: string;
  headers: string[];
  rows: Cell[][];
  /** Column indexes holding rupee amounts, formatted with 2 decimals. */
  amountColumns?: number[];
}

const rupees = (paise: number) => Math.round(paise) / 100;

function partyName(snapshot: DataSnapshot, id: string) {
  return snapshot.parties.find((p) => p.id === id)?.name ?? "";
}

export function trialBalanceTable(snapshot: DataSnapshot, fy: string): Table {
  const tb = trialBalance(buildJournal(snapshot));
  const rows: Cell[][] = tb.rows.map((r) => [r.label, rupees(r.debitPaise), rupees(r.creditPaise)]);
  rows.push(["Total", rupees(tb.debit), rupees(tb.credit)]);
  return {
    name: "Trial Balance",
    title: `${COMPANY.name} · Trial balance · FY ${fy} · ${tb.balanced ? "balanced" : "NOT BALANCED"}`,
    headers: ["Account", "Debit (₹)", "Credit (₹)"],
    rows,
    amountColumns: [1, 2],
  };
}

export function profitAndLossTable(snapshot: DataSnapshot, fy: string): Table {
  const pl = profitAndLoss(snapshot, fy);
  const rows: Cell[][] = [
    ["Sales (taxable)", rupees(pl.salesPaise)],
    ["Less: Purchases (taxable)", rupees(-pl.purchasesPaise)],
    ["Gross profit", rupees(pl.grossProfitPaise)],
    ...pl.expenseByCategory.map((e) => [`Less: ${e.category}`, rupees(-e.amountPaise)]),
    ["Net profit", rupees(pl.netProfitPaise)],
  ];
  return {
    name: "Profit and Loss",
    title: `${COMPANY.name} · Profit and loss · FY ${fy}`,
    headers: ["Particulars", "Amount (₹)"],
    rows,
    amountColumns: [1],
  };
}

export function balanceSheetTable(snapshot: DataSnapshot): Table {
  const bs = balanceSheet(snapshot);
  return {
    name: "Balance Sheet",
    title: `${COMPANY.name} · Balance sheet · as on ${todayIST()} · ${bs.balanced ? "balanced" : "NOT BALANCED"}`,
    headers: ["Side", "Item", "Amount (₹)"],
    rows: [
      ["Assets", "Bank", rupees(bs.bankPaise)],
      ["Assets", "Sundry debtors", rupees(bs.receivablesPaise)],
      ["Assets", "Input GST", rupees(bs.inputGstPaise)],
      ["Liabilities", "Sundry creditors", rupees(bs.payablesPaise)],
      ["Liabilities", "Output GST", rupees(bs.outputGstPaise)],
      ["Capital", "Opening capital", rupees(bs.capitalPaise)],
      ["Capital", "Retained profit", rupees(bs.retainedProfitPaise)],
      ["Total", "Assets", rupees(bs.totalAssetsPaise)],
      ["Total", "Liabilities and capital", rupees(bs.totalLiabilitiesAndCapitalPaise)],
    ],
    amountColumns: [2],
  };
}

export function gstTable(snapshot: DataSnapshot, fy: string): Table {
  const rows: Cell[][] = gstSummary(snapshot, fy).map((m) => [
    m.month,
    rupees(m.outputCgst),
    rupees(m.outputSgst),
    rupees(m.outputIgst),
    rupees(m.inputCgst),
    rupees(m.inputSgst),
    rupees(m.inputIgst),
    rupees(m.inputAvailable),
    rupees(m.netPayable),
  ]);
  return {
    name: "GST Summary",
    title: `${COMPANY.name} · GST summary (accounting view, not a GSTR return) · FY ${fy}`,
    headers: ["Month", "Output CGST", "Output SGST", "Output IGST", "Input CGST", "Input SGST", "Input IGST", "Input available on portal", "Net payable"],
    rows,
    amountColumns: [1, 2, 3, 4, 5, 6, 7, 8],
  };
}

export function registerTable(snapshot: DataSnapshot, fy: string, kind: "sales" | "purchases"): Table {
  const billKind = kind === "sales" ? "sale" : "purchase";
  const rows: Cell[][] = snapshot.bills
    .filter((b) => b.kind === billKind && b.fy === fy)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => [
      b.date,
      b.number,
      partyName(snapshot, b.partyId),
      b.dueDate,
      rupees(b.taxablePaise),
      rupees(b.cgstPaise),
      rupees(b.sgstPaise),
      rupees(b.igstPaise),
      rupees(b.totalPaise),
      b.approval,
      ...(kind === "purchases" ? [ITC_STATUS_LABEL[b.itcStatus ?? "unchecked"]] : []),
    ]);
  const headers = ["Date", "Invoice no.", kind === "sales" ? "Customer" : "Supplier", "Due", "Taxable", "CGST", "SGST", "IGST", "Total", "Status"];
  if (kind === "purchases") headers.push("ITC status");
  return {
    name: kind === "sales" ? "Sales Register" : "Purchase Register",
    title: `${kind === "sales" ? "Sales" : "Purchase"} register · FY ${fy}`,
    headers,
    rows,
    amountColumns: [4, 5, 6, 7, 8],
  };
}

export function paymentRegisterTable(snapshot: DataSnapshot, fy: string, kind: "receipt" | "payment"): Table {
  const rows: Cell[][] = snapshot.payments
    .filter((p) => p.kind === kind && p.fy === fy)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => [p.date, partyName(snapshot, p.partyId), p.mode, p.utr ?? "", rupees(p.amountPaise), p.approval]);
  return {
    name: kind === "receipt" ? "Receipt Register" : "Payment Register",
    title: `${kind === "receipt" ? "Receipts" : "Payments"} · FY ${fy}`,
    headers: ["Date", kind === "receipt" ? "Customer" : "Supplier", "Mode", "UTR", "Amount", "Status"],
    rows,
    amountColumns: [4],
  };
}

export function expenseRegisterTable(snapshot: DataSnapshot, fy: string): Table {
  const rows: Cell[][] = snapshot.expenses
    .filter((e) => e.fy === fy)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.category, e.payee, e.mode, rupees(e.amountPaise), e.approval, e.note ?? ""]);
  return {
    name: "Expense Register",
    title: `Expenses · FY ${fy}`,
    headers: ["Date", "Category", "Payee", "Mode", "Amount", "Status", "Note"],
    rows,
    amountColumns: [4],
  };
}

/** Every entry in the year, all kinds, in one list. */
export function allTransactionsTable(snapshot: DataSnapshot, fy: string): Table {
  const rows: Array<[string, Cell[]]> = [];
  for (const b of snapshot.bills.filter((x) => x.fy === fy)) {
    rows.push([b.date, [b.date, b.kind === "sale" ? "Sales" : "Purchase", b.number, partyName(snapshot, b.partyId), rupees(b.totalPaise), b.approval, b.createdBy]]);
  }
  for (const p of snapshot.payments.filter((x) => x.fy === fy)) {
    rows.push([p.date, [p.date, p.kind === "receipt" ? "Receipt" : "Payment", p.utr ?? "", partyName(snapshot, p.partyId), rupees(p.amountPaise), p.approval, p.createdBy]]);
  }
  for (const e of snapshot.expenses.filter((x) => x.fy === fy)) {
    rows.push([e.date, [e.date, "Expense", e.category, e.payee, rupees(e.amountPaise), e.approval, e.createdBy]]);
  }
  return {
    name: "All Transactions",
    title: `All transactions · FY ${fy}`,
    headers: ["Date", "Type", "Reference", "Party", "Amount", "Status", "Created by"],
    rows: rows.sort((a, b) => a[0].localeCompare(b[0])).map((r) => r[1]),
    amountColumns: [4],
  };
}

export function pendingApprovalsTable(snapshot: DataSnapshot): Table {
  const rows: Cell[][] = [];
  for (const b of snapshot.bills.filter((x) => x.approval === "pending")) {
    rows.push([b.date, b.kind === "sale" ? "Sales bill" : "Purchase bill", b.number, partyName(snapshot, b.partyId), rupees(b.totalPaise), b.createdBy]);
  }
  for (const p of snapshot.payments.filter((x) => x.approval === "pending")) {
    rows.push([p.date, p.kind === "receipt" ? "Receipt" : "Payment", p.utr ?? "", partyName(snapshot, p.partyId), rupees(p.amountPaise), p.createdBy]);
  }
  for (const e of snapshot.expenses.filter((x) => x.approval === "pending")) {
    rows.push([e.date, "Expense", e.category, e.payee, rupees(e.amountPaise), e.createdBy]);
  }
  return {
    name: "Pending Approvals",
    title: "Entries waiting for approval",
    headers: ["Date", "Type", "Reference", "Party", "Amount", "Entered by"],
    rows,
    amountColumns: [4],
  };
}

export function receivablesTable(snapshot: DataSnapshot, today: string): Table {
  const open = openItemsByParty(snapshot, "customer");
  const rows: Cell[][] = [];
  for (const o of open) {
    for (const i of o.items) {
      rows.push([partyName(snapshot, o.partyId), i.number, i.dueDate, rupees(i.remainingPaise)]);
    }
  }
  const b = ageingBuckets(open, today);
  rows.push(["Ageing 0-30", "", "", rupees(b["0-30"])], ["Ageing 31-60", "", "", rupees(b["31-60"])], ["Ageing 61-90", "", "", rupees(b["61-90"])], ["Ageing 90+", "", "", rupees(b["90+"])]);
  return {
    name: "Receivables Ageing",
    title: `Outstanding receivables · as on ${today}`,
    headers: ["Customer", "Invoice", "Due date", "Outstanding"],
    rows,
    amountColumns: [3],
  };
}

export function auditTable(rows: AuditRow[]): Table {
  return {
    name: "Audit Trail",
    title: "Audit trail",
    headers: ["When (UTC)", "Who", "Action", "Record", "Detail"],
    rows: rows.map((r) => [r.at, r.actor, r.action, r.recordId, JSON.stringify(r.detail)]),
  };
}

export function evidenceIndexTable(snapshot: DataSnapshot, attachments: Attachment[]): Table {
  const refOf = (a: Attachment) => {
    if (a.targetType === "bill") {
      const b = snapshot.bills.find((x) => x.id === a.targetId);
      return b ? `${b.kind === "sale" ? "Sales" : "Purchase"} ${b.number}` : a.targetId;
    }
    if (a.targetType === "payment") {
      const p = snapshot.payments.find((x) => x.id === a.targetId);
      return p ? `${p.kind} ${p.utr ?? p.date}` : a.targetId;
    }
    const e = snapshot.expenses.find((x) => x.id === a.targetId);
    return e ? `Expense ${e.category}` : a.targetId;
  };
  return {
    name: "Evidence Index",
    title: "Evidence index",
    headers: ["File", "Linked to", "Category", "Type", "Size (KB)", "SHA-256", "Uploaded by", "Uploaded at"],
    rows: attachments.map((a) => [a.filename, refOf(a), a.category, a.mime, Math.round(a.sizeBytes / 102.4) / 10, a.sha256, a.uploadedBy, a.uploadedAt]),
  };
}
