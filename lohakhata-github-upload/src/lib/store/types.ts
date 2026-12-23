import type {
  AuditRow,
  Attachment,
  AttachmentTarget,
  Bill,
  CompanyProfile,
  DataSnapshot,
  Expense,
  MoneyAccount,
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
  /** Approved data only. Parties waiting for approval are listed by listUnapprovedParties. */
  snapshot(): Promise<DataSnapshot>;

  addParty(party: Party): Promise<void>;
  updateParty(party: Party): Promise<void>;
  /** Parties that are pending, returned or rejected. They do not appear in snapshot() until approved. */
  listUnapprovedParties(): Promise<Party[]>;
  deleteParty(id: string): Promise<void>;

  addBill(bill: Bill): Promise<void>;
  updateBill(bill: Bill): Promise<void>;
  deleteBill(id: string): Promise<void>;

  addPayment(payment: Payment): Promise<void>;
  updatePayment(payment: Payment): Promise<void>;
  deletePayment(id: string): Promise<void>;

  addExpense(expense: Expense): Promise<void>;
  updateExpense(expense: Expense): Promise<void>;
  deleteExpense(id: string): Promise<void>;

  addAttachment(attachment: Attachment): Promise<void>;
  /** Removes the evidence links of one entry. The stored files are kept for the record. */
  deleteAttachmentsFor(targetType: AttachmentTarget, targetId: string): Promise<void>;
  putEvidence(storagePath: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** A one-time address the browser sends the file to directly, so the app server never receives it. */
  createEvidenceUpload(storagePath: string): Promise<string>;
  /** Reads the bytes of a stored evidence file. */
  downloadEvidence(storagePath: string): Promise<Uint8Array>;
  /** Deletes a stored evidence file, for example an upload that was rejected. */
  removeEvidence(storagePath: string): Promise<void>;
  /** A URL the browser can open to view evidence. Signed and short-lived in production. */
  evidenceUrl(storagePath: string): Promise<string>;

  /** Creates or updates a money account. */
  upsertAccount(account: MoneyAccount): Promise<void>;

  addReminder(reminder: ReminderLog): Promise<void>;

  audit(event: Omit<AuditRow, "id">): Promise<void>;
  listAudit(limit: number): Promise<AuditRow[]>;
}

export type { CompanyProfile };
