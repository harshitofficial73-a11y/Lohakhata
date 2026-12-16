import { randomUUID } from "crypto";
import type { AuditRow, Attachment, Bill, DataSnapshot, Expense, Party, Payment, ReminderLog } from "../domain/types";
import type { Store } from "./types";

interface MemoryState extends DataSnapshot {
  audit: AuditRow[];
  evidence: Map<string, { bytes: Uint8Array; mime: string }>;
}

// Kept on globalThis so the data survives Next.js hot reloads in development.
const globalState = globalThis as unknown as { __lohakhataMemory?: MemoryState };

function state(): MemoryState {
  if (!globalState.__lohakhataMemory) {
    globalState.__lohakhataMemory = {
      parties: [],
      bills: [],
      payments: [],
      expenses: [],
      attachments: [],
      reminders: [],
      audit: [],
      evidence: new Map(),
    };
  }
  return globalState.__lohakhataMemory;
}

/** Replaces one record by id, or throws if it is missing. */
function replaceById<T extends { id: string }>(list: T[], item: T, label: string) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) throw new Error(`${label} not found`);
  list[i] = item;
}

/** In-memory store. Data is lost on restart; use SupabaseStore for real books. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;

  async snapshot(): Promise<DataSnapshot> {
    const s = state();
    return {
      parties: [...s.parties],
      bills: [...s.bills],
      payments: [...s.payments],
      expenses: [...s.expenses],
      attachments: [...s.attachments],
      reminders: [...s.reminders],
    };
  }

  async addParty(party: Party): Promise<void> {
    const s = state();
    if (s.parties.some((p) => p.name.toLowerCase() === party.name.toLowerCase())) {
      throw new Error(`A party named "${party.name}" already exists`);
    }
    s.parties.push(party);
  }

  async updateParty(party: Party): Promise<void> {
    replaceById(state().parties, party, "Party");
  }

  async addBill(bill: Bill): Promise<void> {
    state().bills.push(bill);
  }

  async updateBill(bill: Bill): Promise<void> {
    replaceById(state().bills, bill, "Bill");
  }

  async addPayment(payment: Payment): Promise<void> {
    state().payments.push(payment);
  }

  async updatePayment(payment: Payment): Promise<void> {
    replaceById(state().payments, payment, "Payment");
  }

  async addExpense(expense: Expense): Promise<void> {
    state().expenses.push(expense);
  }

  async updateExpense(expense: Expense): Promise<void> {
    replaceById(state().expenses, expense, "Expense");
  }

  async addAttachment(attachment: Attachment): Promise<void> {
    state().attachments.push(attachment);
  }

  async putEvidence(storagePath: string, bytes: Uint8Array, mime: string): Promise<void> {
    state().evidence.set(storagePath, { bytes, mime });
  }

  async evidenceUrl(storagePath: string): Promise<string> {
    return `/api/evidence?path=${encodeURIComponent(storagePath)}`;
  }

  /** Used by the evidence route in memory mode only. */
  readEvidence(storagePath: string) {
    return state().evidence.get(storagePath) ?? null;
  }

  async addReminder(reminder: ReminderLog): Promise<void> {
    state().reminders.push(reminder);
  }

  async audit(event: Omit<AuditRow, "id">): Promise<void> {
    state().audit.push({ id: randomUUID(), ...event });
  }

  async listAudit(limit: number): Promise<AuditRow[]> {
    return [...state().audit].reverse().slice(0, limit);
  }
}
