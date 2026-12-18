import {
  balanceOf,
  signedAmount,
  postExpense,
  postForBill,
  postOpeningBalance,
  postAccountOpening,
  postPayment,
  postReceipt,
  trialBalance,
  type JournalLine,
} from "./ledger";
import { daysBetween, financialYearOf } from "./dates";
import { buildReminders, type OutstandingSummary, type ReminderItem } from "./reminders";
import { itcTotals, supplierItcScorecard, type ItcTotals, type SupplierItcScore } from "./itc";
import type { Paise } from "./money";
import type { DataSnapshot } from "./types";

/** Date from which digital books start. Opening balances are posted on this date. */
export const BOOKS_START_DATE = "2026-12-16";

/**
 * Only approved entries reach the books. Pending, rejected and returned entries are excluded
 * everywhere: journal, receivables, payables, reports and dashboard.
 */
export function booked(snapshot: DataSnapshot): DataSnapshot {
  return {
    ...snapshot,
    bills: snapshot.bills.filter((b) => b.approval === "approved"),
    payments: snapshot.payments.filter((p) => p.approval === "approved"),
    expenses: snapshot.expenses.filter((e) => e.approval === "approved"),
  };
}

/** Every posted journal line for approved entries: opening balances, bills, payments and expenses. */
export function buildJournal(snapshot: DataSnapshot): JournalLine[] {
  const s = booked(snapshot);
  const lines: JournalLine[] = [];
  for (const p of s.parties) {
    lines.push(...postOpeningBalance(p.id, p.openingBalancePaise, BOOKS_START_DATE, financialYearOf(BOOKS_START_DATE)));
  }
  for (const a of snapshot.accounts ?? []) {
    lines.push(...postAccountOpening(a.id, a.openingBalancePaise, BOOKS_START_DATE, financialYearOf(BOOKS_START_DATE)));
  }
  for (const b of s.bills) lines.push(...postForBill(b));
  for (const p of s.payments) lines.push(...(p.kind === "receipt" ? postReceipt(p) : postPayment(p)));
  for (const e of s.expenses) lines.push(...postExpense(e));
  return lines;
}

export interface OpenItem {
  number: string; // invoice number, or "Opening" for an opening balance
  date: string;
  dueDate: string;
  remainingPaise: Paise;
}

export interface PartyOpenItems {
  partyId: string;
  outstandingPaise: Paise;
  items: OpenItem[];
}

/**
 * Open items per customer (receivable) or supplier (payable).
 * Payments are allocated oldest-first (FIFO). Opening balances are the oldest item.
 */
export function openItemsByParty(snapshot: DataSnapshot, kind: "customer" | "supplier"): PartyOpenItems[] {
  const s = booked(snapshot);
  const billKind = kind === "customer" ? "sale" : "purchase";
  const paymentKind = kind === "customer" ? "receipt" : "payment";
  const result: PartyOpenItems[] = [];

  for (const party of s.parties) {
    let settled = s.payments
      .filter((p) => p.kind === paymentKind && p.partyId === party.id)
      .reduce((sum, p) => sum + signedAmount(p), 0);

    const candidates: OpenItem[] = [];
    const opening = kind === "customer" ? party.openingBalancePaise : -party.openingBalancePaise;
    if (opening > 0) candidates.push({ number: "Opening", date: BOOKS_START_DATE, dueDate: BOOKS_START_DATE, remainingPaise: opening });
    for (const b of s.bills.filter((x) => x.kind === billKind && x.partyId === party.id)) {
      candidates.push({ number: b.number, date: b.date, dueDate: b.dueDate, remainingPaise: b.totalPaise });
    }
    candidates.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));

    const items: OpenItem[] = [];
    for (const c of candidates) {
      const use = Math.min(settled, c.remainingPaise);
      settled -= use;
      const remaining = c.remainingPaise - use;
      if (remaining > 0) items.push({ ...c, remainingPaise: remaining });
    }
    const outstandingPaise = items.reduce((sum, i) => sum + i.remainingPaise, 0);
    if (outstandingPaise > 0) result.push({ partyId: party.id, outstandingPaise, items });
  }
  return result;
}

export function toOutstandingSummary(open: PartyOpenItems[]): OutstandingSummary[] {
  return open.map((o) => ({
    partyId: o.partyId,
    outstandingPaise: o.outstandingPaise,
    oldestDueDate: o.items.map((i) => i.dueDate).sort()[0],
    invoiceNumbers: o.items.map((i) => i.number),
  }));
}

export interface AgeingBuckets {
  "0-30": Paise;
  "31-60": Paise;
  "61-90": Paise;
  "90+": Paise;
}

/** Ageing of open items by days past due date. Items not yet due fall into 0-30. */
export function ageingBuckets(open: PartyOpenItems[], today: string): AgeingBuckets {
  const buckets: AgeingBuckets = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
  for (const party of open) {
    for (const item of party.items) {
      const daysPastDue = Math.max(0, daysBetween(item.dueDate, today));
      if (daysPastDue <= 30) buckets["0-30"] += item.remainingPaise;
      else if (daysPastDue <= 60) buckets["31-60"] += item.remainingPaise;
      else if (daysPastDue <= 90) buckets["61-90"] += item.remainingPaise;
      else buckets["90+"] += item.remainingPaise;
    }
  }
  return buckets;
}

/* ------------------------------------------------------ financial statements */

export interface ProfitAndLoss {
  salesPaise: Paise;
  purchasesPaise: Paise;
  expensesPaise: Paise;
  grossProfitPaise: Paise; // sales - purchases (no stock adjustment: stock is not tracked)
  netProfitPaise: Paise; // gross profit - expenses
  expenseByCategory: Array<{ category: string; amountPaise: Paise }>;
}

export function profitAndLoss(snapshot: DataSnapshot, fy: string): ProfitAndLoss {
  const s = booked(snapshot);
  const inFy = (date: string) => financialYearOf(date) === fy;
  const salesPaise = s.bills.filter((b) => b.kind === "sale" && inFy(b.date)).reduce((t, b) => t + b.taxablePaise, 0);
  const purchasesPaise = s.bills.filter((b) => b.kind === "purchase" && inFy(b.date)).reduce((t, b) => t + b.taxablePaise, 0);
  const exp = s.expenses.filter((e) => inFy(e.date));
  const expensesPaise = exp.reduce((t, e) => t + signedAmount(e), 0);
  const byCat = new Map<string, Paise>();
  for (const e of exp) byCat.set(e.category, (byCat.get(e.category) ?? 0) + signedAmount(e));
  const grossProfitPaise = salesPaise - purchasesPaise;
  return {
    salesPaise,
    purchasesPaise,
    expensesPaise,
    grossProfitPaise,
    netProfitPaise: grossProfitPaise - expensesPaise,
    expenseByCategory: [...byCat.entries()]
      .map(([category, amountPaise]) => ({ category, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise),
  };
}

export interface BalanceSheet {
  bankPaise: Paise;
  receivablesPaise: Paise;
  inputGstPaise: Paise;
  payablesPaise: Paise;
  outputGstPaise: Paise;
  capitalPaise: Paise; // opening capital and opening position
  retainedProfitPaise: Paise; // net profit from the books (all years, to the date)
  totalAssetsPaise: Paise;
  totalLiabilitiesAndCapitalPaise: Paise;
  balanced: boolean;
}

/** Balance sheet from the books. Assets = liabilities + capital + profit is checked and reported. */
export function balanceSheet(snapshot: DataSnapshot): BalanceSheet {
  const journal = buildJournal(snapshot);
  const bank = balanceOf(journal, "BANK");
  const debtors = balanceOf(journal, "DEBTORS");
  const inputGst = balanceOf(journal, "INPUT_GST");
  const creditors = -balanceOf(journal, "CREDITORS");
  const outputGst = -balanceOf(journal, "OUTPUT_GST");
  const capital = -balanceOf(journal, "CAPITAL");
  const sales = -balanceOf(journal, "SALES");
  const purchases = balanceOf(journal, "PURCHASES");
  const expenses = balanceOf(journal, "EXPENSES");
  const profit = sales - purchases - expenses;

  const assets = bank + debtors + inputGst;
  const liabilities = creditors + outputGst + capital + profit;
  return {
    bankPaise: bank,
    receivablesPaise: debtors,
    inputGstPaise: inputGst,
    payablesPaise: creditors,
    outputGstPaise: outputGst,
    capitalPaise: capital,
    retainedProfitPaise: profit,
    totalAssetsPaise: assets,
    totalLiabilitiesAndCapitalPaise: liabilities,
    balanced: assets === liabilities,
  };
}

export { trialBalance };

export interface GstMonth {
  month: string; // "2026-12"
  outputCgst: Paise;
  outputSgst: Paise;
  outputIgst: Paise;
  inputCgst: Paise;
  inputSgst: Paise;
  inputIgst: Paise;
  inputAvailable: Paise; // input tax on purchase bills marked Available
  netPayable: Paise; // output - input (accounting view, not a return)
}

/**
 * Accounting GST summary by month for one FY. This is a management view,
 * not a statutory GSTR return; filing is outside this version.
 */
export function gstSummary(snapshot: DataSnapshot, fy: string): GstMonth[] {
  const s = booked(snapshot);
  const months = new Map<string, GstMonth>();
  const row = (month: string) => {
    const m = months.get(month) ?? {
      month,
      outputCgst: 0,
      outputSgst: 0,
      outputIgst: 0,
      inputCgst: 0,
      inputSgst: 0,
      inputIgst: 0,
      inputAvailable: 0,
      netPayable: 0,
    };
    months.set(month, m);
    return m;
  };
  for (const b of s.bills) {
    if (b.fy !== fy) continue;
    const m = row(b.date.slice(0, 7));
    if (b.kind === "sale") {
      m.outputCgst += b.cgstPaise;
      m.outputSgst += b.sgstPaise;
      m.outputIgst += b.igstPaise;
    } else {
      m.inputCgst += b.cgstPaise;
      m.inputSgst += b.sgstPaise;
      m.inputIgst += b.igstPaise;
      if (b.itcStatus === "available") m.inputAvailable += b.cgstPaise + b.sgstPaise + b.igstPaise;
    }
  }
  for (const m of months.values()) {
    m.netPayable = m.outputCgst + m.outputSgst + m.outputIgst - (m.inputCgst + m.inputSgst + m.inputIgst);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/* ----------------------------------------------------------------- dashboard */

export interface MonthlyPoint {
  month: string; // "2026-12"
  salesPaise: Paise;
  purchasesPaise: Paise;
}

export interface Dashboard {
  fy: string;
  salesPaise: Paise; // taxable value of approved sales bills in the FY
  purchasesPaise: Paise; // taxable value of approved purchase bills in the FY
  expensesPaise: Paise;
  grossProfitPaise: Paise;
  netProfitPaise: Paise;
  receivablesPaise: Paise; // from posted Debtors balances
  payablesPaise: Paise; // from posted Creditors balances
  bankPaise: Paise; // from posted Bank balance
  itc: ItcTotals;
  itcAtRiskPaise: Paise; // not available + mismatch
  pendingApprovals: number;
  reminders: ReminderItem[];
  remindersDueCount: number;
  ageingReceivables: AgeingBuckets;
  ageingPayables: AgeingBuckets;
  monthly: MonthlyPoint[];
  supplierScores: SupplierItcScore[];
  customerOutstanding: Array<{ partyName: string; outstandingPaise: number }>;
}

/** Optional month range (YYYY-MM, inclusive) narrowing the sales, purchase, profit and monthly figures. */
export interface MonthRange {
  from?: string;
  to?: string;
}

export function buildDashboard(snapshot: DataSnapshot, today: string, fy: string, range: MonthRange = {}): Dashboard {
  const s0 = booked(snapshot);
  const inRange = (date: string) => {
    const m = date.slice(0, 7);
    return (!range.from || m >= range.from) && (!range.to || m <= range.to);
  };
  // Sales, purchases, expenses and profit follow the month range. Balances and ageing stay as of today.
  const s = { ...s0, bills: s0.bills.filter((b) => inRange(b.date)), expenses: s0.expenses.filter((e) => inRange(e.date)) };
  const billsFy = s.bills.filter((b) => b.fy === fy);

  const monthlyMap = new Map<string, MonthlyPoint>();
  for (const b of billsFy) {
    const month = b.date.slice(0, 7);
    const p = monthlyMap.get(month) ?? { month, salesPaise: 0, purchasesPaise: 0 };
    if (b.kind === "sale") p.salesPaise += b.taxablePaise;
    else p.purchasesPaise += b.taxablePaise;
    monthlyMap.set(month, p);
  }

  const pl = profitAndLoss({ ...snapshot, bills: s.bills, expenses: s.expenses }, fy);
  const journal = buildJournal(snapshot);
  const itc = itcTotals(s.bills);

  const customerOpen = openItemsByParty(snapshot, "customer");
  const supplierOpen = openItemsByParty(snapshot, "supplier");
  const reminders = buildReminders({
    parties: snapshot.parties,
    outstanding: toOutstandingSummary(customerOpen),
    reminders: snapshot.reminders,
    today,
  });

  const pending =
    snapshot.bills.filter((b) => b.approval === "pending").length +
    snapshot.payments.filter((p) => p.approval === "pending").length +
    snapshot.expenses.filter((e) => e.approval === "pending").length;

  return {
    fy,
    salesPaise: pl.salesPaise,
    purchasesPaise: pl.purchasesPaise,
    expensesPaise: pl.expensesPaise,
    grossProfitPaise: pl.grossProfitPaise,
    netProfitPaise: pl.netProfitPaise,
    receivablesPaise: balanceOf(journal, "DEBTORS"),
    payablesPaise: -balanceOf(journal, "CREDITORS"),
    bankPaise: balanceOf(journal, "BANK"),
    itc,
    itcAtRiskPaise: itc.notAvailable + itc.mismatch,
    pendingApprovals: pending,
    reminders,
    remindersDueCount: reminders.filter((r) => r.isDue).length,
    ageingReceivables: ageingBuckets(customerOpen, today),
    ageingPayables: ageingBuckets(supplierOpen, today),
    monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    supplierScores: supplierItcScorecard(s.bills, snapshot.parties),
    customerOutstanding: customerOpen
      .map((o) => ({
        partyName: snapshot.parties.find((p) => p.id === o.partyId)?.name ?? "Unknown",
        outstandingPaise: o.outstandingPaise,
      }))
      .sort((a, b) => b.outstandingPaise - a.outstandingPaise),
  };
}
