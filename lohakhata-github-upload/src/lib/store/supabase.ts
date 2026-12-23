import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AuditRow,
  Attachment,
  MoneyAccount,
  Bill,
  DataSnapshot,
  Expense,
  Party,
  Payment,
  ReminderLog,
} from "../domain/types";
import type { Store } from "./types";

export const EVIDENCE_BUCKET = "evidence";

/**
 * Supabase implementation. Server-side only: it uses the service-role key, which must never
 * reach the browser. This key bypasses Row Level Security, so authorisation lives in the server
 * actions (role checks) and every write goes through them.
 */
export class SupabaseStore implements Store {
  readonly kind = "supabase" as const;
  private db: SupabaseClient;

  constructor(
    private companyId: string,
    url: string,
    serviceRoleKey: string,
  ) {
    this.db = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  private async must<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data as T;
  }

  private rows(table: string) {
    return this.db.from(table).select("*").eq("company_id", this.companyId);
  }

  async snapshot(): Promise<DataSnapshot> {
    const [parties, bills, payments, expenses, attachments, reminders, accounts] = await Promise.all([
      this.must(this.rows("parties").eq("approval", "approved").order("name")),
      this.must(this.rows("bills").order("bill_date")),
      this.must(this.rows("payments").order("payment_date")),
      this.must(this.rows("expenses").order("expense_date")),
      this.must(this.rows("attachments").order("uploaded_at")),
      this.must(this.rows("reminder_logs").order("sent_at")),
      this.must(this.rows("money_accounts").order("created_at")),
    ]);
    return {
      parties: (parties as Row[]).map(toParty),
      bills: (bills as Row[]).map(toBill),
      payments: (payments as Row[]).map(toPayment),
      expenses: (expenses as Row[]).map(toExpense),
      attachments: (attachments as Row[]).map(toAttachment),
      reminders: (reminders as Row[]).map(toReminder),
      accounts: (accounts as Row[]).map(toAccount),
    };
  }

  async addParty(p: Party): Promise<void> {
    await this.must(
      this.db.from("parties").insert({
        id: p.id,
        company_id: this.companyId,
        name: p.name,
        type: p.type,
        gstin: p.gstin ?? null,
        phone: p.phone ?? null,
        credit_days: p.creditDays,
        opening_balance_paise: p.openingBalancePaise,
        ...approvalColumns(p),
      }).select(),
    );
  }

  async updateParty(p: Party): Promise<void> {
    await this.must(
      this.db
        .from("parties")
        .update({
          name: p.name,
          type: p.type,
          gstin: p.gstin ?? null,
          phone: p.phone ?? null,
          credit_days: p.creditDays,
          opening_balance_paise: p.openingBalancePaise,
          ...approvalColumns(p),
        })
        .eq("id", p.id)
        .eq("company_id", this.companyId)
        .select(),
    );
  }

  async listUnapprovedParties(): Promise<Party[]> {
    const data = await this.must(this.rows("parties").neq("approval", "approved").order("name"));
    return (data as Row[]).map(toParty);
  }

  async deleteParty(id: string): Promise<void> {
    await this.must(this.db.from("parties").delete().eq("id", id).eq("company_id", this.companyId).select());
  }

  async deleteBill(id: string): Promise<void> {
    await this.must(this.db.from("bills").delete().eq("id", id).eq("company_id", this.companyId).select());
  }

  async deletePayment(id: string): Promise<void> {
    await this.must(this.db.from("payments").delete().eq("id", id).eq("company_id", this.companyId).select());
  }

  async deleteExpense(id: string): Promise<void> {
    await this.must(this.db.from("expenses").delete().eq("id", id).eq("company_id", this.companyId).select());
  }

  async deleteAttachmentsFor(targetType: Attachment["targetType"], targetId: string): Promise<void> {
    await this.must(
      this.db
        .from("attachments")
        .delete()
        .eq("company_id", this.companyId)
        .eq("target_type", targetType)
        .eq("target_id", targetId)
        .select(),
    );
  }

  async addBill(b: Bill): Promise<void> {
    await this.must(
      this.db.from("bills").insert({
        id: b.id,
        company_id: this.companyId,
        kind: b.kind,
        number: b.number,
        bill_date: b.date,
        due_date: b.dueDate,
        party_id: b.partyId,
        fy: b.fy,
        taxable_paise: b.taxablePaise,
        cgst_paise: b.cgstPaise,
        sgst_paise: b.sgstPaise,
        igst_paise: b.igstPaise,
        total_paise: b.totalPaise,
        itc_status: b.itcStatus ?? null,
        itc_checked_on: b.itcCheckedOn ?? null,
        itc_note: b.itcNote ?? null,
        description: b.description ?? null,
        delivery_location: b.deliveryLocation ?? null,
        ...approvalColumns(b),
        created_at: b.createdAt,
      }).select(),
    );
  }

  async updateBill(b: Bill): Promise<void> {
    await this.must(
      this.db
        .from("bills")
        .update({
          number: b.number,
          bill_date: b.date,
          due_date: b.dueDate,
          party_id: b.partyId,
          fy: b.fy,
          taxable_paise: b.taxablePaise,
          cgst_paise: b.cgstPaise,
          sgst_paise: b.sgstPaise,
          igst_paise: b.igstPaise,
          total_paise: b.totalPaise,
          description: b.description ?? null,
          delivery_location: b.deliveryLocation ?? null,
          itc_status: b.itcStatus ?? null,
          itc_checked_on: b.itcCheckedOn ?? null,
          itc_note: b.itcNote ?? null,
          ...approvalColumns(b),
        })
        .eq("id", b.id)
        .eq("company_id", this.companyId)
        .select(),
    );
  }

  async addPayment(p: Payment): Promise<void> {
    await this.must(
      this.db.from("payments").insert({
        id: p.id,
        company_id: this.companyId,
        kind: p.kind,
        payment_date: p.date,
        party_id: p.partyId,
        amount_paise: p.amountPaise,
        mode: p.mode,
        utr: p.utr ?? null,
        fy: p.fy,
        reversal_of: p.reversalOf ?? null,
        description: p.description ?? null,
        account_id: p.accountId ?? null,
        ...approvalColumns(p),
        created_at: p.createdAt,
      }).select(),
    );
  }

  async updatePayment(p: Payment): Promise<void> {
    await this.must(
      this.db
        .from("payments")
        .update({
          kind: p.kind,
          payment_date: p.date,
          party_id: p.partyId,
          amount_paise: p.amountPaise,
          mode: p.mode,
          utr: p.utr ?? null,
          fy: p.fy,
          description: p.description ?? null,
          account_id: p.accountId ?? null,
          ...approvalColumns(p),
        })
        .eq("id", p.id)
        .eq("company_id", this.companyId)
        .select(),
    );
  }

  async addExpense(e: Expense): Promise<void> {
    await this.must(
      this.db.from("expenses").insert({
        id: e.id,
        company_id: this.companyId,
        expense_date: e.date,
        fy: e.fy,
        category: e.category,
        payee: e.payee,
        amount_paise: e.amountPaise,
        mode: e.mode,
        note: e.note ?? null,
        reversal_of: e.reversalOf ?? null,
        account_id: e.accountId ?? null,
        ...approvalColumns(e),
        created_at: e.createdAt,
      }).select(),
    );
  }

  async updateExpense(e: Expense): Promise<void> {
    await this.must(
      this.db
        .from("expenses")
        .update({
          expense_date: e.date,
          fy: e.fy,
          category: e.category,
          payee: e.payee,
          amount_paise: e.amountPaise,
          mode: e.mode,
          note: e.note ?? null,
          account_id: e.accountId ?? null,
          ...approvalColumns(e),
        })
        .eq("id", e.id)
        .eq("company_id", this.companyId)
        .select(),
    );
  }

  async addAttachment(a: Attachment): Promise<void> {
    await this.must(
      this.db.from("attachments").insert({
        id: a.id,
        company_id: this.companyId,
        target_type: a.targetType,
        target_id: a.targetId,
        storage_path: a.storagePath,
        filename: a.filename,
        mime: a.mime,
        size_bytes: a.sizeBytes,
        sha256: a.sha256,
        category: a.category,
        uploaded_by: a.uploadedBy,
        uploaded_at: a.uploadedAt,
      }).select(),
    );
  }

  async putEvidence(storagePath: string, bytes: Uint8Array, mime: string): Promise<void> {
    const { error } = await this.db.storage.from(EVIDENCE_BUCKET).upload(storagePath, bytes, {
      contentType: mime,
      upsert: false,
    });
    if (error) throw new Error(error.message);
  }

  async createEvidenceUpload(storagePath: string): Promise<string> {
    const { data, error } = await this.db.storage.from(EVIDENCE_BUCKET).createSignedUploadUrl(storagePath);
    if (error || !data) throw new Error(error?.message ?? "Could not start the upload");
    return data.signedUrl;
  }

  async downloadEvidence(storagePath: string): Promise<Uint8Array> {
    const { data, error } = await this.db.storage.from(EVIDENCE_BUCKET).download(storagePath);
    if (error || !data) throw new Error(error?.message ?? "Could not read the file");
    return new Uint8Array(await data.arrayBuffer());
  }

  async removeEvidence(storagePath: string): Promise<void> {
    await this.db.storage.from(EVIDENCE_BUCKET).remove([storagePath]);
  }

  async evidenceUrl(storagePath: string): Promise<string> {
    const { data, error } = await this.db.storage.from(EVIDENCE_BUCKET).createSignedUrl(storagePath, 300);
    if (error || !data) throw new Error(error?.message ?? "Could not create link");
    return data.signedUrl;
  }

  /** Creates or updates a money account (name, kind, opening balance, active). */
  async upsertAccount(a: MoneyAccount): Promise<void> {
    await this.must(
      this.db
        .from("money_accounts")
        .upsert(
          {
            id: a.id,
            company_id: this.companyId,
            name: a.name,
            kind: a.kind,
            opening_balance_paise: a.openingBalancePaise,
            active: a.active,
            sanctioned_limit_paise: a.sanctionedLimitPaise ?? null,
          },
          { onConflict: "id" },
        )
        .select(),
    );
  }

  async addReminder(r: ReminderLog): Promise<void> {
    await this.must(
      this.db.from("reminder_logs").insert({
        id: r.id,
        company_id: this.companyId,
        party_id: r.partyId,
        sent_at: r.sentAt,
        outstanding_paise: r.outstandingPaise,
        channel: r.channel,
      }).select(),
    );
  }

  async audit(e: Omit<AuditRow, "id">): Promise<void> {
    await this.must(
      this.db.from("audit_logs").insert({
        company_id: this.companyId,
        actor: e.actor,
        action: e.action,
        record_id: e.recordId,
        detail: e.detail,
        at: e.at,
      }).select(),
    );
  }

  async listAudit(limit: number): Promise<AuditRow[]> {
    const data = await this.must(
      this.rows("audit_logs").order("at", { ascending: false }).limit(limit),
    );
    return (data as Row[]).map((r) => ({
      id: String(r.id),
      at: String(r.at),
      actor: String(r.actor),
      action: String(r.action),
      recordId: String(r.record_id ?? ""),
      detail: (r.detail ?? {}) as Record<string, unknown>,
    }));
  }
}

/* ---- row mappers: snake_case database rows to camelCase domain objects ---- */

type Row = Record<string, unknown>;

function approvalColumns(x: { approval: string; createdBy: string; approvedBy?: string; approvedAt?: string; remark?: string }) {
  return {
    approval: x.approval,
    created_by: x.createdBy,
    approved_by: x.approvedBy ?? null,
    approved_at: x.approvedAt ?? null,
    remark: x.remark ?? null,
  };
}

function approvalFrom(r: Row) {
  return {
    approval: r.approval as Bill["approval"],
    createdBy: String(r.created_by),
    approvedBy: (r.approved_by as string | null) ?? undefined,
    approvedAt: (r.approved_at as string | null) ?? undefined,
    remark: (r.remark as string | null) ?? undefined,
  };
}

function toParty(r: Row): Party {
  return {
    id: String(r.id),
    name: String(r.name),
    type: r.type as Party["type"],
    gstin: (r.gstin as string | null) ?? undefined,
    phone: (r.phone as string | null) ?? undefined,
    creditDays: Number(r.credit_days),
    openingBalancePaise: Number(r.opening_balance_paise),
    ...approvalFrom(r),
  };
}

function toBill(r: Row): Bill {
  return {
    id: String(r.id),
    kind: r.kind as Bill["kind"],
    number: String(r.number),
    date: String(r.bill_date),
    dueDate: String(r.due_date),
    partyId: String(r.party_id),
    fy: String(r.fy),
    taxablePaise: Number(r.taxable_paise),
    cgstPaise: Number(r.cgst_paise),
    sgstPaise: Number(r.sgst_paise),
    igstPaise: Number(r.igst_paise),
    totalPaise: Number(r.total_paise),
    itcStatus: (r.itc_status as Bill["itcStatus"]) ?? undefined,
    itcCheckedOn: (r.itc_checked_on as string | null) ?? undefined,
    itcNote: (r.itc_note as string | null) ?? undefined,
    description: (r.description as string | null) ?? undefined,
    deliveryLocation: (r.delivery_location as string | null) ?? undefined,
    createdAt: String(r.created_at),
    ...approvalFrom(r),
  };
}

function toPayment(r: Row): Payment {
  return {
    id: String(r.id),
    kind: r.kind as Payment["kind"],
    date: String(r.payment_date),
    partyId: String(r.party_id),
    amountPaise: Number(r.amount_paise),
    mode: r.mode as Payment["mode"],
    utr: (r.utr as string | null) ?? undefined,
    fy: String(r.fy),
    createdAt: String(r.created_at),
    reversalOf: (r.reversal_of as string | null) ?? undefined,
    description: (r.description as string | null) ?? undefined,
    accountId: (r.account_id as string | null) ?? undefined,
    ...approvalFrom(r),
  };
}

function toExpense(r: Row): Expense {
  return {
    id: String(r.id),
    date: String(r.expense_date),
    fy: String(r.fy),
    category: String(r.category),
    payee: String(r.payee),
    amountPaise: Number(r.amount_paise),
    mode: r.mode as Expense["mode"],
    note: (r.note as string | null) ?? undefined,
    createdAt: String(r.created_at),
    reversalOf: (r.reversal_of as string | null) ?? undefined,
    accountId: (r.account_id as string | null) ?? undefined,
    ...approvalFrom(r),
  };
}

function toAccount(r: Row): MoneyAccount {
  return {
    id: String(r.id),
    name: String(r.name),
    kind: r.kind as MoneyAccount["kind"],
    openingBalancePaise: Number(r.opening_balance_paise),
    active: Boolean(r.active),
    sanctionedLimitPaise: r.sanctioned_limit_paise == null ? undefined : Number(r.sanctioned_limit_paise),
  };
}

function toAttachment(r: Row): Attachment {
  return {
    id: String(r.id),
    targetType: r.target_type as Attachment["targetType"],
    targetId: String(r.target_id),
    storagePath: String(r.storage_path),
    filename: String(r.filename),
    mime: String(r.mime),
    sizeBytes: Number(r.size_bytes),
    sha256: String(r.sha256),
    category: String(r.category),
    uploadedBy: String(r.uploaded_by),
    uploadedAt: String(r.uploaded_at),
  };
}

function toReminder(r: Row): ReminderLog {
  return {
    id: String(r.id),
    partyId: String(r.party_id),
    sentAt: String(r.sent_at),
    outstandingPaise: Number(r.outstanding_paise),
    channel: r.channel as ReminderLog["channel"],
  };
}
