import { assertPaise, type Paise } from "./money";
import { assertIsoDate, financialYearOf } from "./dates";
import type { Bill, BillKind, Expense, Party, Payment } from "./types";

/** Chart of accounts used by the posting engine. */
export type AccountCode =
  | "BANK"
  | "DEBTORS"
  | "CREDITORS"
  | "SALES"
  | "PURCHASES"
  | "EXPENSES"
  | "INPUT_GST"
  | "OUTPUT_GST"
  | "CAPITAL";

export const ACCOUNT_LABEL: Record<AccountCode, string> = {
  BANK: "Bank",
  DEBTORS: "Sundry debtors",
  CREDITORS: "Sundry creditors",
  SALES: "Sales",
  PURCHASES: "Purchases",
  EXPENSES: "Expenses",
  INPUT_GST: "Input GST",
  OUTPUT_GST: "Output GST",
  CAPITAL: "Capital and opening",
};

export interface JournalLine {
  voucherId: string;
  date: string;
  fy: string;
  account: AccountCode;
  partyId?: string;
  debitPaise: Paise;
  creditPaise: Paise;
  /** For BANK lines: which money account moved. Missing means the first savings account. */
  moneyAccountId?: string;
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

export interface BillInput {
  kind: BillKind;
  number: string;
  date: string;
  dueDate: string;
  partyId: string;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  description?: string;
  deliveryLocation?: string;
}

/**
 * Validates a bill and returns its total. Rules:
 * - all amounts are non-negative whole paise, taxable value > 0
 * - intra-state (CGST+SGST) and inter-state (IGST) cannot both be charged
 * - CGST must equal SGST
 * - due date is not before invoice date
 */
export function validateBill(input: BillInput): Paise {
  assertIsoDate(input.date, "Invoice date");
  assertIsoDate(input.dueDate, "Due date");
  if (!input.number.trim()) throw new LedgerError("Invoice number is required");
  if (!input.partyId) throw new LedgerError("Party is required");
  assertPaise(input.taxablePaise, "Taxable value");
  assertPaise(input.cgstPaise, "CGST");
  assertPaise(input.sgstPaise, "SGST");
  assertPaise(input.igstPaise, "IGST");
  if (input.taxablePaise === 0) throw new LedgerError("Taxable value must be greater than zero");
  if (input.cgstPaise !== input.sgstPaise) throw new LedgerError("CGST and SGST must be equal");
  if ((input.cgstPaise > 0 || input.sgstPaise > 0) && input.igstPaise > 0) {
    throw new LedgerError("A bill cannot carry both CGST/SGST and IGST");
  }
  if (input.dueDate < input.date) throw new LedgerError("Due date cannot be before the invoice date");
  return input.taxablePaise + input.cgstPaise + input.sgstPaise + input.igstPaise;
}

/** Approval fields given at creation: admins approve their own entries, operators submit for approval. */
export function initialApproval(actor: string, isAdmin: boolean, at: string) {
  return isAdmin
    ? { approval: "approved" as const, createdBy: actor, approvedBy: actor, approvedAt: at }
    : { approval: "pending" as const, createdBy: actor };
}

export function buildBill(
  id: string,
  input: BillInput,
  createdAt: string,
  who: { actor: string; isAdmin: boolean } = { actor: "system", isAdmin: true },
): Bill {
  const totalPaise = validateBill(input);
  return {
    id,
    kind: input.kind,
    number: input.number.trim(),
    date: input.date,
    dueDate: input.dueDate,
    partyId: input.partyId,
    fy: financialYearOf(input.date),
    taxablePaise: input.taxablePaise,
    cgstPaise: input.cgstPaise,
    sgstPaise: input.sgstPaise,
    igstPaise: input.igstPaise,
    totalPaise,
    description: input.description?.trim() || undefined,
    deliveryLocation: input.deliveryLocation?.trim() || undefined,
    itcStatus: input.kind === "purchase" ? "unchecked" : undefined,
    createdAt,
    ...initialApproval(who.actor, who.isAdmin, createdAt),
  };
}

function line(
  voucherId: string,
  date: string,
  fy: string,
  account: AccountCode,
  side: "Dr" | "Cr",
  amount: Paise,
  partyId?: string,
  moneyAccountId?: string,
): JournalLine | null {
  if (amount === 0) return null;
  return {
    voucherId,
    date,
    fy,
    account,
    partyId,
    debitPaise: side === "Dr" ? amount : 0,
    creditPaise: side === "Cr" ? amount : 0,
    ...(moneyAccountId ? { moneyAccountId } : {}),
  };
}

function compact(lines: Array<JournalLine | null>): JournalLine[] {
  return lines.filter((l): l is JournalLine => l !== null);
}

/** Sales bill: Dr Debtors (total), Cr Sales (taxable), Cr Output GST (tax). */
export function postSaleBill(bill: Bill): JournalLine[] {
  const tax = bill.cgstPaise + bill.sgstPaise + bill.igstPaise;
  const lines = compact([
    line(bill.id, bill.date, bill.fy, "DEBTORS", "Dr", bill.totalPaise, bill.partyId),
    line(bill.id, bill.date, bill.fy, "SALES", "Cr", bill.taxablePaise),
    line(bill.id, bill.date, bill.fy, "OUTPUT_GST", "Cr", tax),
  ]);
  assertBalanced(lines);
  return lines;
}

/**
 * Purchase bill: Dr Purchases (taxable), Dr Input GST (tax), Cr Creditors (total).
 * ITC claimability is tracked separately on the bill (itcStatus); the GST stays in
 * Input GST so that a later "not available" result is handled by a journal, not a silent edit.
 */
export function postPurchaseBill(bill: Bill): JournalLine[] {
  const tax = bill.cgstPaise + bill.sgstPaise + bill.igstPaise;
  const lines = compact([
    line(bill.id, bill.date, bill.fy, "PURCHASES", "Dr", bill.taxablePaise),
    line(bill.id, bill.date, bill.fy, "INPUT_GST", "Dr", tax),
    line(bill.id, bill.date, bill.fy, "CREDITORS", "Cr", bill.totalPaise, bill.partyId),
  ]);
  assertBalanced(lines);
  return lines;
}

/** Swaps debit and credit on every line. Used for reversing entries. */
function invert(lines: JournalLine[]): JournalLine[] {
  return lines.map((l) => ({ ...l, debitPaise: l.creditPaise, creditPaise: l.debitPaise }));
}

/** Receipt from customer: Dr Bank, Cr Debtors. Does not touch income. A reversal swaps the sides. */
export function postReceipt(p: Payment): JournalLine[] {
  if (p.kind !== "receipt") throw new LedgerError("Not a receipt");
  const lines = compact([
    line(p.id, p.date, p.fy, "BANK", "Dr", p.amountPaise, undefined, p.accountId),
    line(p.id, p.date, p.fy, "DEBTORS", "Cr", p.amountPaise, p.partyId),
  ]);
  assertBalanced(lines);
  return p.reversalOf ? invert(lines) : lines;
}

/** Payment to supplier: Dr Creditors, Cr Bank. A reversal swaps the sides. */
export function postPayment(p: Payment): JournalLine[] {
  if (p.kind !== "payment") throw new LedgerError("Not a payment");
  const lines = compact([
    line(p.id, p.date, p.fy, "CREDITORS", "Dr", p.amountPaise, p.partyId),
    line(p.id, p.date, p.fy, "BANK", "Cr", p.amountPaise, undefined, p.accountId),
  ]);
  assertBalanced(lines);
  return p.reversalOf ? invert(lines) : lines;
}

/** Expense paid from bank: Dr Expenses, Cr Bank. A reversal swaps the sides. */
export function postExpense(e: Expense): JournalLine[] {
  const lines = compact([
    line(e.id, e.date, e.fy, "EXPENSES", "Dr", e.amountPaise),
    line(e.id, e.date, e.fy, "BANK", "Cr", e.amountPaise, undefined, e.accountId),
  ]);
  assertBalanced(lines);
  return e.reversalOf ? invert(lines) : lines;
}

/** Amount that counts in totals: a reversal counts negatively. */
export function signedAmount(x: { amountPaise: number; reversalOf?: string }): number {
  return x.reversalOf ? -x.amountPaise : x.amountPaise;
}

/** Every voucher must balance. Throws if total debit != total credit or a line has both sides. */
export function assertBalanced(lines: JournalLine[]): void {
  let dr = 0;
  let cr = 0;
  for (const l of lines) {
    if (l.debitPaise > 0 && l.creditPaise > 0) throw new LedgerError("Line has both debit and credit");
    dr += l.debitPaise;
    cr += l.creditPaise;
  }
  if (dr !== cr) throw new LedgerError(`Voucher does not balance: Dr ${dr} Cr ${cr}`);
}

export function postForBill(bill: Bill): JournalLine[] {
  return bill.kind === "sale" ? postSaleBill(bill) : postPurchaseBill(bill);
}

/**
 * Opening balance of a party: Dr Debtors (receivable) or Cr Creditors (payable),
 * balanced against Capital so the opening position as a whole stays in balance.
 * Receivable: Dr Debtors, Cr Capital. Payable: Cr Creditors, Dr Capital.
 */
export function postOpeningBalance(
  partyId: string,
  openingBalancePaise: Paise,
  date: string,
  fy: string,
): JournalLine[] {
  if (openingBalancePaise === 0) return [];
  const voucherId = `opening-${partyId}`;
  const abs = Math.abs(openingBalancePaise);
  const receivable = openingBalancePaise > 0;
  const lines: JournalLine[] = [
    {
      voucherId,
      date,
      fy,
      account: receivable ? "DEBTORS" : "CREDITORS",
      partyId,
      debitPaise: receivable ? abs : 0,
      creditPaise: receivable ? 0 : abs,
    },
    {
      voucherId,
      date,
      fy,
      account: "CAPITAL",
      debitPaise: receivable ? 0 : abs,
      creditPaise: receivable ? abs : 0,
    },
  ];
  assertBalanced(lines);
  return lines;
}

/**
 * Opening balance of a money account: positive = money held (Dr Bank), balanced against Capital.
 * Negative = owed, as on a credit card (Cr Bank). Voucher id starts with "opening-" so ledgers label it.
 */
export function postAccountOpening(
  accountId: string,
  openingBalancePaise: Paise,
  date: string,
  fy: string,
): JournalLine[] {
  if (openingBalancePaise === 0) return [];
  const voucherId = `opening-account-${accountId}`;
  const abs = Math.abs(openingBalancePaise);
  const held = openingBalancePaise > 0;
  const lines: JournalLine[] = [
    { voucherId, date, fy, account: "BANK", moneyAccountId: accountId, debitPaise: held ? abs : 0, creditPaise: held ? 0 : abs },
    { voucherId, date, fy, account: "CAPITAL", debitPaise: held ? 0 : abs, creditPaise: held ? abs : 0 },
  ];
  assertBalanced(lines);
  return lines;
}

export function sumDebitCredit(lines: JournalLine[]): { debit: Paise; credit: Paise } {
  return lines.reduce(
    (acc, l) => ({ debit: acc.debit + l.debitPaise, credit: acc.credit + l.creditPaise }),
    { debit: 0, credit: 0 },
  );
}

/** Net balance of an account (positive = debit), optionally for one party. */
export function balanceOf(lines: JournalLine[], account: AccountCode, partyId?: string): Paise {
  return lines
    .filter((l) => l.account === account && (partyId === undefined || l.partyId === partyId))
    .reduce((acc, l) => acc + l.debitPaise - l.creditPaise, 0);
}

export interface TrialBalanceRow {
  account: AccountCode;
  label: string;
  debitPaise: Paise;
  creditPaise: Paise;
}

/** Trial balance by account. Total debit must equal total credit; the caller checks this. */
export function trialBalance(lines: JournalLine[]): { rows: TrialBalanceRow[]; debit: Paise; credit: Paise; balanced: boolean } {
  const accounts = Object.keys(ACCOUNT_LABEL) as AccountCode[];
  const rows: TrialBalanceRow[] = [];
  for (const account of accounts) {
    const net = balanceOf(lines, account);
    if (net === 0) continue;
    rows.push({
      account,
      label: ACCOUNT_LABEL[account],
      debitPaise: net > 0 ? net : 0,
      creditPaise: net < 0 ? -net : 0,
    });
  }
  const { debit, credit } = sumDebitCredit(lines);
  return { rows, debit, credit, balanced: debit === credit };
}
