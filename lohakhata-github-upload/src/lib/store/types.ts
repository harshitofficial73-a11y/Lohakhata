import type {
  AuditRow,
  Attachment,
  Bill,
  CompanyProfile,
  DataSnapshot,
  Expense,
  Party,
  Payment,
  ReminderLog,
} from "../domain/types";

/**
 * Persistence boundary. The domain layer never talks to a database directly.
 * Two implementations: MemoryStore (local development and tests) and SupabaseStore (production).
 */
export interface Store {
  readonly kind: "memory" | "supabase";
  snapshot(): Promise<DataSnapshot>;

  addParty(party: Party): Promise<void>;
  updateParty(party: Party): Promise<void>;

  addBill(bill: Bill): Promise<void>;
  updateBill(bill: Bill): Promise<void>;

  addPayment(payment: Payment): Promise<void>;
  updatePayment(payment: Payment): Promise<void>;

  addExpense(expense: Expense): Promise<void>;
  updateExpense(expense: Expense): Promise<void>;

  addAttachment(attachment: Attachment): Promise<void>;
  putEvidence(storagePath: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** A URL the browser can open to view evidence. Signed and short-lived in production. */
  evidenceUrl(storagePath: string): Promise<string>;

  addReminder(reminder: ReminderLog): Promise<void>;

  audit(event: Omit<AuditRow, "id">): Promise<void>;
  listAudit(limit: number): Promise<AuditRow[]>;
}

export type { CompanyProfile };
