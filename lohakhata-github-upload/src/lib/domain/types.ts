import type { Paise } from "./money";

export type PartyType = "customer" | "supplier" | "both";

/** A place money sits: a savings account, the cash box, or a credit card. */
export type AccountKind = "savings" | "cash" | "cc_limit";

export interface MoneyAccount {
  id: string;
  name: string;
  kind: AccountKind;
  openingBalancePaise: Paise; // positive = money held; negative = owed (for a credit card)
  active: boolean;
  sanctionedLimitPaise?: Paise; // CC limit facilities only: the sanctioned limit
}

export interface Party extends Approvable {
  id: string;
  name: string;
  type: PartyType;
  gstin?: string;
  phone?: string; // digits only, with country code, e.g. 919876543210
  creditDays: number;
  openingBalancePaise: Paise; // Dr (receivable) if positive, Cr (payable) if negative
}

export type BillKind = "sale" | "purchase";

/**
 * ITC (input tax credit) status of a purchase bill, set by an operator after
 * checking the bill on the GST portal against the supplier's filed return data.
 */
export type ItcStatus =
  | "unchecked" // not yet checked on the GST portal
  | "available" // appears on the portal, credit can be claimed
  | "not_available" // supplier has not uploaded / not reflected
  | "mismatch"; // appears, but GSTIN, number, date or amount differs

/**
 * Approval state. Operator entries start as pending. Only approved entries reach the ledger.
 * Admin entries are approved on creation.
 */
export type ApprovalStatus = "pending" | "approved" | "rejected" | "returned";

export interface Approvable {
  approval: ApprovalStatus;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  remark?: string; // rejection reason or return-for-correction note
}

export interface Bill extends Approvable {
  id: string;
  kind: BillKind;
  number: string; // invoice number as printed on the bill
  date: string; // invoice date YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  partyId: string;
  fy: string; // e.g. "2026-27"
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalPaise: Paise;
  deliveryLocation?: string; // sales bills: free text, where the goods were delivered
  itcStatus?: ItcStatus; // purchase bills only
  itcCheckedOn?: string;
  itcNote?: string;
  description?: string; // free text: what the bill is for
  createdAt: string; // ISO timestamp
}

export type PaymentKind = "receipt" | "payment";

export type PaymentMode = "NEFT" | "RTGS" | "IMPS" | "UPI" | "Cheque" | "Cash" | "Other";

export interface Payment extends Approvable {
  id: string;
  kind: PaymentKind; // receipt = money in from customer, payment = money out to supplier
  date: string;
  partyId: string;
  amountPaise: Paise;
  mode: PaymentMode;
  utr?: string; // bank reference, unique per bank account when present
  description?: string; // free text: what the money was for
  fy: string;
  createdAt: string;
  /** Set on a reversing entry: the id of the original payment it undoes. Its amount counts negatively. */
  reversalOf?: string;
  /** The money account the amount moved through. Entries without one belong to the first savings account. */
  accountId?: string;
}

/** Business expense paid from the bank (rent, electricity, freight, salaries, bank charges...). */
export interface Expense extends Approvable {
  id: string;
  date: string;
  fy: string;
  category: string;
  payee: string;
  amountPaise: Paise;
  mode: PaymentMode;
  note?: string;
  createdAt: string;
  /** Set on a reversing entry: the id of the original expense it undoes. */
  reversalOf?: string;
  /** The money account the amount was paid from. Entries without one belong to the first savings account. */
  accountId?: string;
}

export type AttachmentTarget = "bill" | "payment" | "expense";

/** Expense categories from the chart of accounts. */
export const EXPENSE_CATEGORIES = [
  "Raw material purchases",
  "Electricity",
  "Salaries",
  "Wages",
  "Rent",
  "Transportation",
  "Repairs and maintenance",
  "Professional fees",
  "Bank charges",
  "Interest expenses",
  "Office expenses",
  "Miscellaneous expenses",
  "Small expenses (petty cash)",
] as const;

/** Category used by the small-expense quick form. */
export const SMALL_EXPENSE_CATEGORY = "Small expenses (petty cash)";

export const EVIDENCE_CATEGORIES = [
  "Supplier invoice",
  "Customer invoice",
  "Payment screenshot",
  "Bank statement",
  "Delivery receipt",
  "Purchase order",
  "Expense bill",
  "Other",
] as const;

export interface Attachment {
  id: string;
  targetType: AttachmentTarget;
  targetId: string;
  storagePath: string; // path inside the private evidence bucket
  filename: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  category: string;
  uploadedBy: string;
  uploadedAt: string;
}

/** A customer message sent (or opened) from WhatsApp. */
export interface ReminderLog {
  id: string;
  partyId: string;
  sentAt: string; // ISO timestamp
  outstandingPaise: Paise;
  channel: "whatsapp" | "whatsapp_api";
}

export interface DataSnapshot {
  parties: Party[];
  bills: Bill[];
  payments: Payment[];
  expenses: Expense[];
  attachments: Attachment[];
  reminders: ReminderLog[];
  accounts?: MoneyAccount[]; // optional so older fixtures without accounts still work; missing means none
}

export interface AuditRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  recordId: string;
  detail: Record<string, unknown>;
}

export interface CompanyProfile {
  name: string;
  appName: string;
  gstin?: string;
  stateCode?: string;
}
