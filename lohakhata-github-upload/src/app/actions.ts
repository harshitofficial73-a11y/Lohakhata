"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/store";
import { getCurrentUser, requireAdmin, type CurrentUser } from "@/lib/auth/session";
import { parseRupeesToPaise, MoneyError } from "@/lib/domain/money";
import { buildBill, initialApproval, LedgerError, type BillInput } from "@/lib/domain/ledger";
import { checkBillDuplicate, checkPaymentDuplicate, hasBlocking } from "@/lib/domain/duplicates";
import { recordItcCheck, ItcError, ITC_STATUSES } from "@/lib/domain/itc";
import { financialYearOf, todayIST, assertIsoDate } from "@/lib/domain/dates";
import { reminderMessage } from "@/lib/domain/reminders";
import { parseOpeningCsv } from "@/lib/domain/opening";
import {
  EXPENSE_CATEGORIES,
  EVIDENCE_CATEGORIES,
  type Attachment,
  type Bill,
  type BillKind,
  type Expense,
  type AccountKind,
  type ItcStatus,
  type MoneyAccount,
  type Party,
  type PartyType,
  type Payment,
  type PaymentKind,
  type PaymentMode,
} from "@/lib/domain/types";
import { sniffEvidenceType, sha256Hex, evidenceStoragePath, safeFilename, type EvidenceMime } from "@/lib/evidence";
import { COMPANY, DEEMED_GST_RATE } from "@/config/company";

export interface ActionState {
  ok: boolean;
  message?: string;
  errors?: string[];
  warnings?: string[];
  needsConfirm?: boolean;
}

/** Credit periods offered on the party form. */
const CREDIT_DAY_OPTIONS = [7, 15, 30] as const;

const PAYMENT_MODES: PaymentMode[] = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "Other"];
const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const isOn = (fd: FormData, key: string) => fd.get(key) === "on";

function fail(errors: string[]): ActionState {
  return { ok: false, errors };
}

function errMessage(e: unknown): string {
  if (e instanceof LedgerError || e instanceof MoneyError || e instanceof ItcError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

function companyId(): string {
  return process.env.LOHAKHATA_COMPANY_ID ?? "local";
}

/** Every write needs a signed-in member. Local mode has no sign-in and uses a local admin. */
async function member(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in required");
  return user;
}

/** Refreshes every page that shows book data after a write. */
function revalidateAll() {
  for (const path of ["/", "/bills", "/payments", "/expenses", "/approvals", "/reminders", "/itc", "/parties", "/bank", "/reports", "/evidence", "/opening", "/audit", "/accounts"]) {
    revalidatePath(path);
  }
}

/** A file or camera photo that came with an entry form, already checked and read. */
interface PendingEvidence {
  /** Set when the browser already uploaded the file to this storage path. */
  storagePath?: string;
  filename: string;
  bytes: Uint8Array;
  mime: EvidenceMime;
  category: string;
}

/**
 * Starts a direct upload. The browser sends the file to the returned address, so the file never passes
 * through the app server and no size cap applies here. The form then sends back only the path.
 */
export async function prepareEvidenceUploadAction(
  filename: string,
): Promise<{ ok: true; path: string; url: string } | { ok: false; error: string }> {
  await member();
  const path = `${companyId()}/uploads/${randomUUID()}-${safeFilename(filename)}`;
  try {
    const url = await getStore().createEvidenceUpload(path);
    return { ok: true, path, url };
  } catch (e) {
    return { ok: false, error: errMessage(e) };
  }
}

/**
 * Reads the file of an entry form. The browser normally uploads it first and sends only its path
 * (evidencePath); a file posted directly is read here. Returns null when nothing was attached, the
 * checked file, or an error message. Runs before the entry is saved so a bad file stops the save.
 */
async function evidenceFromForm(
  store: ReturnType<typeof getStore>,
  fd: FormData,
  category: string,
): Promise<PendingEvidence | string | null> {
  const uploaded = str(fd, "evidencePath");
  if (uploaded) {
    if (!uploaded.startsWith(`${companyId()}/uploads/`) || uploaded.includes("..")) {
      return "The uploaded file is not valid. Attach it again.";
    }
    // A rejected upload is removed so it does not stay in storage unlinked.
    const discard = () => store.removeEvidence(uploaded).catch(() => undefined);
    if (!(EVIDENCE_CATEGORIES as readonly string[]).includes(category)) {
      await discard();
      return "Choose a category for the attached file";
    }
    let bytes: Uint8Array;
    try {
      bytes = await store.downloadEvidence(uploaded);
    } catch {
      return "Could not read the uploaded file. Attach it again.";
    }
    const mime = sniffEvidenceType(bytes);
    if (!mime) {
      await discard();
      return "Attached file type is not allowed. Use PDF, JPG, PNG or XLSX.";
    }
    return { storagePath: uploaded, filename: str(fd, "evidenceName") || "file", bytes, mime, category };
  }

  const file = [fd.get("file"), fd.get("photo")].find((f): f is File => f instanceof File && f.size > 0) ?? null;
  if (!file) return null;
  if (!(EVIDENCE_CATEGORIES as readonly string[]).includes(category)) return "Choose a category for the attached file";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffEvidenceType(bytes);
  if (!mime) return "Attached file type is not allowed. Use PDF, JPG, PNG or XLSX.";
  return { filename: file.name || "photo.jpg", bytes, mime, category };
}

async function pendingEvidence(fd: FormData): Promise<PendingEvidence | string | null> {
  return evidenceFromForm(getStore(), fd, str(fd, "evidenceCategory") || "Other");
}

/** Saves a checked file to the evidence store and links it to one bill, payment or expense. */
async function storeEvidence(
  store: ReturnType<typeof getStore>,
  user: CurrentUser,
  targetType: Attachment["targetType"],
  targetId: string,
  ev: PendingEvidence,
) {
  const id = randomUUID();
  let storagePath = ev.storagePath;
  if (!storagePath) {
    storagePath = evidenceStoragePath(companyId(), targetType, targetId, id, ev.filename);
    await store.putEvidence(storagePath, ev.bytes, ev.mime);
  }
  const now = new Date().toISOString();
  const attachment: Attachment = {
    id,
    targetType,
    targetId,
    storagePath,
    filename: ev.filename,
    mime: ev.mime,
    sizeBytes: ev.bytes.length,
    sha256: sha256Hex(ev.bytes),
    category: ev.category,
    uploadedBy: user.email,
    uploadedAt: now,
  };
  await store.addAttachment(attachment);
  await store.audit({ actor: user.email, action: "attachment.upload", recordId: id, detail: { targetType, targetId, sha256: attachment.sha256 }, at: now });
}

/** A payment or expense must go through an active account once accounts are set up. */
function accountProblem(snapshot: { accounts?: MoneyAccount[] }, accountId?: string): string | undefined {
  const accounts = snapshot.accounts ?? [];
  if (accounts.length === 0) return undefined; // accounts not set up yet: entries stay unassigned
  if (!accountId) return "Choose the account the money moved through";
  const a = accounts.find((x) => x.id === accountId);
  if (!a || !a.active) return "Choose an active account";
  return undefined;
}

/* ----------------------------------------------------------------- parties */

interface PartyValues {
  name: string;
  type: PartyType;
  phone?: string;
  gstin?: string;
  creditDays: number;
  openingBalancePaise: number;
}

/** Reads and checks the party form. Shared by create and edit. */
function readPartyForm(fd: FormData): { errors: string[]; values?: PartyValues } {
  const name = str(fd, "name");
  const type = str(fd, "type") as PartyType;
  const phone = str(fd, "phone").replace(/[\s+-]/g, "");
  const gstin = str(fd, "gstin").toUpperCase();
  const creditDays = Number(str(fd, "creditDays") || "0");
  const openingRaw = str(fd, "openingAmount");
  const openingSide = str(fd, "openingSide");

  const errors: string[] = [];
  if (!name) errors.push("Party name is required");
  if (!["customer", "supplier", "both"].includes(type)) errors.push("Choose customer, supplier or both");
  if (phone && !/^\d{10,13}$/.test(phone)) errors.push("Phone must be 10 digits (with country code if not Indian)");
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) errors.push("GSTIN must be 15 characters");
  if (!(CREDIT_DAY_OPTIONS as readonly number[]).includes(creditDays)) errors.push("Choose credit days: 7, 15 or 30");
  if (!openingRaw) errors.push("Opening balance is required. Enter 0 if there is none.");
  if (openingSide !== "Dr" && openingSide !== "Cr") errors.push("Choose Dr (they owe you) or Cr (you owe them)");
  let openingAmount = 0;
  if (openingRaw) {
    try {
      openingAmount = parseRupeesToPaise(openingRaw);
    } catch (e) {
      errors.push(errMessage(e));
    }
  }
  if (errors.length) return { errors };

  // Same rule as the Opening balances import: Dr is a receivable (positive), Cr a payable (negative).
  const openingBalancePaise = openingSide === "Dr" ? openingAmount : -openingAmount;
  return {
    errors: [],
    values: { name, type, phone: phone || undefined, gstin: gstin || undefined, creditDays, openingBalancePaise },
  };
}

/**
 * Creates a party with its opening balance. Admin's party goes live at once. An operator's party waits
 * for admin approval and does not reach the books, or the bill and payment forms, until approved.
 */
export async function createPartyAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  const parsed = readPartyForm(fd);
  if (!parsed.values) return fail(parsed.errors);
  const v = parsed.values;
  const isAdmin = user.role === "admin";
  const now = new Date().toISOString();
  const party: Party = { id: randomUUID(), ...v, ...initialApproval(user.email, isAdmin, now) };
  try {
    const store = getStore();
    await store.addParty(party);
    await store.audit({
      actor: user.email,
      action: "party.create",
      recordId: party.id,
      detail: { name: v.name, opening: v.openingBalancePaise, creditDays: v.creditDays, approval: party.approval },
      at: now,
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return {
    ok: true,
    message: isAdmin
      ? `Saved ${v.name}`
      : `Sent for approval: ${v.name}. It reaches the books only after an admin approves it.`,
  };
}

/** Admin edits an approved party, including its opening balance. */
export async function updatePartyAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  const id = str(fd, "id");
  const parsed = readPartyForm(fd);
  if (!parsed.values) return fail(parsed.errors);
  const v = parsed.values;
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const existing = snapshot.parties.find((p) => p.id === id);
    if (!existing) return fail(["Party not found"]);
    if (snapshot.parties.some((p) => p.id !== id && p.name.toLowerCase() === v.name.toLowerCase())) {
      return fail([`A party named "${v.name}" already exists`]);
    }
    // A party cannot change its role while entries depend on the old one.
    const bills = snapshot.bills.filter((b) => b.partyId === id);
    const payments = snapshot.payments.filter((p) => p.partyId === id);
    if (v.type === "customer" && (bills.some((b) => b.kind === "purchase") || payments.some((p) => p.kind === "payment"))) {
      return fail([`${existing.name} has supplier entries, so it must stay a supplier or both`]);
    }
    if (v.type === "supplier" && (bills.some((b) => b.kind === "sale") || payments.some((p) => p.kind === "receipt"))) {
      return fail([`${existing.name} has customer entries, so it must stay a customer or both`]);
    }
    const at = new Date().toISOString();
    await store.updateParty({ ...existing, ...v });
    await store.audit({
      actor: user.email,
      action: "party.update",
      recordId: id,
      detail: { name: v.name, type: v.type, opening: v.openingBalancePaise, creditDays: v.creditDays },
      at,
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Party updated" };
}

/* ----------------------------------------------------------------- bills */

export async function createBillAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  // A bill id in the form means an admin is correcting an existing bill.
  const editId = str(fd, "id");
  if (editId && user.role !== "admin") return fail(["Only admin can change an entry"]);
  const kind = str(fd, "kind") as BillKind;
  const number = str(fd, "number");
  const date = str(fd, "date");
  const dueDate = str(fd, "dueDate");
  const partyId = str(fd, "partyId");
  const totalRaw = str(fd, "total");
  const interState = isOn(fd, "interState");
  const confirm = isOn(fd, "confirmWarnings");
  const description = str(fd, "description");

  const errors: string[] = [];
  if (kind !== "sale" && kind !== "purchase") errors.push("Bill type is missing");
  try {
    assertIsoDate(date, "Invoice date");
    assertIsoDate(dueDate, "Due date");
  } catch (e) {
    errors.push(errMessage(e));
  }
  if (errors.length) return fail(errors);
  const evidence = await pendingEvidence(fd);
  if (typeof evidence === "string") return fail([evidence]);

  let totalPaise: number;
  try {
    totalPaise = parseRupeesToPaise(totalRaw);
  } catch (e) {
    return fail([errMessage(e)]);
  }
  if (totalPaise <= 0) return fail(["Enter the total amount"]);

  // The amount entered includes the deemed GST, so the taxable value and tax are split back out of it, in paise.
  const rate = DEEMED_GST_RATE;
  const taxablePaise = Math.round((totalPaise * 100) / (100 + rate));
  const totalTax = totalPaise - taxablePaise;
  const cgst = Math.floor(totalTax / 2);
  const input: BillInput = {
    kind,
    number,
    date,
    dueDate,
    partyId,
    taxablePaise,
    cgstPaise: interState ? 0 : cgst,
    sgstPaise: interState ? 0 : totalTax - cgst,
    igstPaise: interState ? totalTax : 0,
    description: description || undefined,
    // Free text. Only sales bills record where the goods went.
    deliveryLocation: kind === "sale" ? str(fd, "deliveryLocation") || undefined : undefined,
  };

  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const existing = editId ? snapshot.bills.find((b) => b.id === editId) : undefined;
    if (editId && !existing) return fail(["Bill not found"]);
    if (existing && existing.kind !== kind) return fail(["A sales bill cannot become a purchase bill. Delete it and enter a new one."]);
    const party = snapshot.parties.find((p) => p.id === partyId);
    if (!party) return fail(["Choose a party"]);
    if (kind === "sale" && party.type === "supplier") return fail([`${party.name} is a supplier, not a customer`]);
    if (kind === "purchase" && party.type === "customer") return fail([`${party.name} is a customer, not a supplier`]);

    const now = new Date().toISOString();
    const built = buildBill(existing?.id ?? randomUUID(), input, existing?.createdAt ?? now, {
      actor: user.email,
      isAdmin: user.role === "admin",
    });
    // An edit keeps the entry's approval, original author and ITC check.
    const bill: Bill = existing
      ? {
          ...built,
          approval: existing.approval,
          createdBy: existing.createdBy,
          approvedBy: existing.approvedBy,
          approvedAt: existing.approvedAt,
          remark: existing.remark,
          itcStatus: existing.itcStatus,
          itcCheckedOn: existing.itcCheckedOn,
          itcNote: existing.itcNote,
        }
      : built;
    const dup = checkBillDuplicate(
      { kind, number: bill.number, partyId, fy: bill.fy, date, totalPaise: bill.totalPaise },
      snapshot.bills.filter((b) => b.id !== bill.id),
    );
    if (hasBlocking(dup)) return fail(dup.blocking);
    if (dup.warnings.length && !confirm) {
      return { ok: false, needsConfirm: true, warnings: dup.warnings, message: "Check the warning, then save again to confirm." };
    }

    if (existing) await store.updateBill(bill);
    else await store.addBill(bill);
    if (evidence) await storeEvidence(store, user, "bill", bill.id, evidence);
    await store.audit({
      actor: user.email,
      action: `${kind}.${existing ? "update" : "create"}`,
      recordId: bill.id,
      detail: { number: bill.number, total: bill.totalPaise, party: party.name, approval: bill.approval },
      at: now,
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  if (editId) return { ok: true, message: `Saved changes to bill ${number.trim()}` };
  const awaitingApproval = user.role !== "admin";
  return {
    ok: true,
    message: awaitingApproval
      ? `Sent for approval: ${kind === "sale" ? "sales" : "purchase"} bill ${number.trim()}`
      : `Saved ${kind === "sale" ? "sales" : "purchase"} bill ${number.trim()}`,
  };
}

/* -------------------------------------------------------------- payments */

export async function createPaymentAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  const editId = str(fd, "id");
  if (editId && user.role !== "admin") return fail(["Only admin can change an entry"]);
  const kind = str(fd, "kind") as PaymentKind;
  const date = str(fd, "date") || todayIST();
  const partyId = str(fd, "partyId");
  const amountRaw = str(fd, "amount");
  const mode = str(fd, "mode") as PaymentMode;
  const utr = str(fd, "utr");
  const description = str(fd, "description");
  const accountId = str(fd, "accountId") || undefined;
  const confirm = isOn(fd, "confirmWarnings");

  const errors: string[] = [];
  if (kind !== "receipt" && kind !== "payment") errors.push("Choose receipt or payment");
  if (!PAYMENT_MODES.includes(mode)) errors.push("Choose a payment mode");
  if (!partyId) errors.push("Choose a party");
  try {
    assertIsoDate(date, "Date");
  } catch (e) {
    errors.push(errMessage(e));
  }
  if (errors.length) return fail(errors);
  const evidence = await pendingEvidence(fd);
  if (typeof evidence === "string") return fail([evidence]);

  let amountPaise: number;
  try {
    amountPaise = parseRupeesToPaise(amountRaw);
  } catch (e) {
    return fail([errMessage(e)]);
  }
  if (amountPaise <= 0) return fail(["Amount must be greater than zero"]);

  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const existing = editId ? snapshot.payments.find((p) => p.id === editId) : undefined;
    if (editId && !existing) return fail(["Payment not found"]);
    const accountError = accountProblem(snapshot, accountId);
    if (accountError) return fail([accountError]);
    if (existing && (existing.reversalOf || snapshot.payments.some((p) => p.reversalOf === editId))) {
      return fail(["A reversed payment cannot be changed. Its reversal stays in the books."]);
    }
    if (existing && existing.kind !== kind) return fail(["A receipt cannot become a payment. Delete it and enter a new one."]);
    const party = snapshot.parties.find((p) => p.id === partyId);
    if (!party) return fail(["Choose a party"]);
    if (kind === "receipt" && party.type === "supplier") return fail([`${party.name} is a supplier; record a payment instead`]);
    if (kind === "payment" && party.type === "customer") return fail([`${party.name} is a customer; record a receipt instead`]);

    const now = new Date().toISOString();
    const payment: Payment = {
      id: existing?.id ?? randomUUID(),
      kind,
      date,
      partyId,
      amountPaise,
      mode,
      utr: utr || undefined,
      description: description || undefined,
      accountId,
      fy: financialYearOf(date),
      createdAt: existing?.createdAt ?? now,
      ...(existing
        ? {
            approval: existing.approval,
            createdBy: existing.createdBy,
            approvedBy: existing.approvedBy,
            approvedAt: existing.approvedAt,
            remark: existing.remark,
          }
        : initialApproval(user.email, user.role === "admin", now)),
    };
    const dup = checkPaymentDuplicate(
      { kind, partyId, utr: payment.utr, amountPaise, date },
      snapshot.payments.filter((p) => p.id !== payment.id),
    );
    if (hasBlocking(dup)) return fail(dup.blocking);
    if (dup.warnings.length && !confirm) {
      return { ok: false, needsConfirm: true, warnings: dup.warnings, message: "Check the warning, then save again to confirm." };
    }

    if (existing) await store.updatePayment(payment);
    else await store.addPayment(payment);
    if (evidence) await storeEvidence(store, user, "payment", payment.id, evidence);
    await store.audit({
      actor: user.email,
      action: `${kind}.${existing ? "update" : "create"}`,
      recordId: payment.id,
      detail: { amount: amountPaise, party: party.name, utr: payment.utr ?? null, approval: payment.approval },
      at: now,
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  if (editId) return { ok: true, message: "Saved changes" };
  return { ok: true, message: kind === "receipt" ? "Receipt saved" : "Payment saved" };
}

/* -------------------------------------------------------------- expenses */

export async function createExpenseAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  const editId = str(fd, "id");
  if (editId && user.role !== "admin") return fail(["Only admin can change an entry"]);
  const date = str(fd, "date") || todayIST();
  const category = str(fd, "category");
  const payee = str(fd, "payee");
  const amountRaw = str(fd, "amount");
  const mode = str(fd, "mode") as PaymentMode;
  const note = str(fd, "description");
  const accountId = str(fd, "accountId") || undefined;

  const errors: string[] = [];
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) errors.push("Choose an expense category");
  if (!payee) errors.push("Payee is required");
  if (!PAYMENT_MODES.includes(mode)) errors.push("Choose how it was paid");
  try {
    assertIsoDate(date, "Date");
  } catch (e) {
    errors.push(errMessage(e));
  }
  if (errors.length) return fail(errors);
  const evidence = await pendingEvidence(fd);
  if (typeof evidence === "string") return fail([evidence]);

  let amountPaise: number;
  try {
    amountPaise = parseRupeesToPaise(amountRaw);
  } catch (e) {
    return fail([errMessage(e)]);
  }
  if (amountPaise <= 0) return fail(["Amount must be greater than zero"]);

  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const existing = editId ? snapshot.expenses.find((e) => e.id === editId) : undefined;
    if (editId && !existing) return fail(["Expense not found"]);
    const accountError = accountProblem(snapshot, accountId);
    if (accountError) return fail([accountError]);
    if (existing && (existing.reversalOf || snapshot.expenses.some((e) => e.reversalOf === editId))) {
      return fail(["A reversed expense cannot be changed. Its reversal stays in the books."]);
    }
    const now = new Date().toISOString();
    const expense: Expense = {
      id: existing?.id ?? randomUUID(),
      date,
      fy: financialYearOf(date),
      category,
      payee,
      amountPaise,
      mode,
      note: note || undefined,
      accountId,
      createdAt: existing?.createdAt ?? now,
      ...(existing
        ? {
            approval: existing.approval,
            createdBy: existing.createdBy,
            approvedBy: existing.approvedBy,
            approvedAt: existing.approvedAt,
            remark: existing.remark,
          }
        : initialApproval(user.email, user.role === "admin", now)),
    };
    if (existing) await store.updateExpense(expense);
    else await store.addExpense(expense);
    if (evidence) await storeEvidence(store, user, "expense", expense.id, evidence);
    await store.audit({
      actor: user.email,
      action: `expense.${existing ? "update" : "create"}`,
      recordId: expense.id,
      detail: { category, amount: amountPaise, approval: expense.approval },
      at: now,
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  if (editId) return { ok: true, message: "Saved changes" };
  return { ok: true, message: "Expense saved" };
}

/* --------------------------------------------- delete (admin only) */

/**
 * Admin deletes a party or an entry. Refused while other entries depend on it: a party with bills or
 * payments, or an entry that has a reversal. Evidence files are kept; only their links are removed.
 * The audit trail records what was deleted.
 */
export async function deleteRecordAction(kind: "party" | EntryKind, id: string): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const at = new Date().toISOString();
    if (kind === "party") {
      const existing =
        snapshot.parties.find((p) => p.id === id) ?? (await store.listUnapprovedParties()).find((p) => p.id === id);
      if (!existing) return fail(["Party not found"]);
      const linked = snapshot.bills.filter((b) => b.partyId === id).length + snapshot.payments.filter((p) => p.partyId === id).length;
      if (linked > 0) return fail([`${existing.name} has ${linked} bill(s) or payment(s). Delete or reverse them first.`]);
      await store.deleteParty(id);
      await store.audit({
        actor: user.email,
        action: "party.delete",
        recordId: id,
        detail: { name: existing.name, opening: existing.openingBalancePaise, approval: existing.approval },
        at,
      });
    } else {
      const existing = await findEntry(kind, id);
      if (!existing) return fail(["Entry not found"]);
      const hasReversal = snapshot.payments.some((p) => p.reversalOf === id) || snapshot.expenses.some((e) => e.reversalOf === id);
      if (hasReversal) return fail(["This entry has a reversal. Delete the reversal first."]);
      if (kind === "bill") await store.deleteBill(id);
      else if (kind === "payment") await store.deletePayment(id);
      else await store.deleteExpense(id);
      await store.deleteAttachmentsFor(kind, id);
      await store.audit({ actor: user.email, action: `${kind}.delete`, recordId: id, detail: { record: existing }, at });
    }
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Deleted. The audit trail keeps a record." };
}

/* ------------------------------------------------- approvals and reversals */

type EntryKind = "bill" | "payment" | "expense" | "party";
type Entry = Bill | Payment | Expense | Party;

async function findEntry(kind: EntryKind, id: string): Promise<Entry | undefined> {
  const store = getStore();
  if (kind === "party") return (await store.listUnapprovedParties()).find((p) => p.id === id);
  const snapshot = await store.snapshot();
  if (kind === "bill") return snapshot.bills.find((b) => b.id === id);
  if (kind === "payment") return snapshot.payments.find((p) => p.id === id);
  return snapshot.expenses.find((e) => e.id === id);
}

/** Writes an updated entry back to the store table it came from. */
async function saveEntry(kind: EntryKind, entry: Entry) {
  const store = getStore();
  if (kind === "party") return store.updateParty(entry as Party);
  if (kind === "bill") return store.updateBill(entry as Bill);
  if (kind === "payment") return store.updatePayment(entry as Payment);
  return store.updateExpense(entry as Expense);
}

/** Admin approves a pending entry or party. The approval posts it to the books. */
export async function approveAction(kind: EntryKind, id: string): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  try {
    const found = await findEntry(kind, id);
    if (!found) return fail(["Entry not found"]);
    if (found.approval !== "pending") return fail(["Only pending entries can be approved"]);
    const at = new Date().toISOString();
    await saveEntry(kind, { ...found, approval: "approved", approvedBy: user.email, approvedAt: at, remark: undefined });
    await getStore().audit({ actor: user.email, action: `${kind}.approve`, recordId: id, detail: {}, at });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Approved and posted to the books" };
}

/**
 * Admin rejects or returns an entry with a mandatory reason. A rejected party is removed from the
 * party list; the reason is kept in the audit trail. Parties can only be rejected.
 */
export async function rejectOrReturnAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  const kind = str(fd, "kind") as EntryKind;
  const id = str(fd, "id");
  const mode = str(fd, "mode") === "returned" ? "returned" : "rejected";
  const remark = str(fd, "remark");
  if (!remark) return fail(["Give a reason. The person who entered it needs to know what to correct."]);
  if (kind === "party" && mode === "returned") return fail(["Parties can only be rejected. Reject it with a reason."]);
  try {
    const found = await findEntry(kind, id);
    if (!found) return fail(["Entry not found"]);
    if (found.approval !== "pending") return fail(["Only pending entries can be rejected or returned"]);
    const at = new Date().toISOString();
    if (kind === "party") {
      await getStore().deleteParty(id);
      await getStore().audit({ actor: user.email, action: "party.reject", recordId: id, detail: { name: (found as Party).name, remark }, at });
    } else {
      await saveEntry(kind, { ...found, approval: mode, remark, approvedBy: user.email, approvedAt: at } as Entry);
      await getStore().audit({ actor: user.email, action: `${kind}.${mode}`, recordId: id, detail: { remark }, at });
    }
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: mode === "returned" ? "Returned for correction" : "Rejected" };
}

/**
 * Admin reverses an approved payment or expense. The original stays in the audit trail;
 * the reversal is a new entry whose postings are the opposite of the original.
 */
export async function reverseEntryAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  const kind = str(fd, "kind") as "payment" | "expense";
  const id = str(fd, "id");
  const reason = str(fd, "reason");
  if (!reason) return fail(["Give a reason for the reversal"]);
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const now = new Date().toISOString();
    const date = todayIST();
    if (kind === "payment") {
      const original = snapshot.payments.find((p) => p.id === id);
      if (!original || original.approval !== "approved" || original.reversalOf) return fail(["Only an approved, unreversed payment can be reversed"]);
      if (snapshot.payments.some((p) => p.reversalOf === id)) return fail(["This payment is already reversed"]);
      // A reversal does not repeat the bank reference, so the UTR unique index is not triggered.
      const reversal: Payment = { ...original, id: randomUUID(), date, fy: financialYearOf(date), utr: undefined, reversalOf: id, createdAt: now, approval: "approved", createdBy: user.email, approvedBy: user.email, approvedAt: now, remark: reason };
      await store.addPayment(reversal);
    } else {
      const original = snapshot.expenses.find((e) => e.id === id);
      if (!original || original.approval !== "approved" || original.reversalOf) return fail(["Only an approved, unreversed expense can be reversed"]);
      if (snapshot.expenses.some((e) => e.reversalOf === id)) return fail(["This expense is already reversed"]);
      const reversal: Expense = { ...original, id: randomUUID(), date, fy: financialYearOf(date), reversalOf: id, createdAt: now, approval: "approved", createdBy: user.email, approvedBy: user.email, approvedAt: now, remark: reason };
      await store.addExpense(reversal);
    }
    await store.audit({ actor: user.email, action: `${kind}.reverse`, recordId: id, detail: { reason }, at: now });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Reversed with an adjusting entry. The original stays in the audit trail." };
}

/* ------------------------------------------------------- opening balances */

/** Admin only. Sets opening balances from CSV rows. Capital absorbs the difference so the books balance. */
export async function importOpeningAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  const text = String(fd.get("csv") ?? "");
  if (!text.trim()) return fail(["Paste the opening balances first"]);
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const parsed = parseOpeningCsv(text, snapshot.parties);
    if (parsed.errors.length) return fail(parsed.errors);
    if (parsed.rows.length === 0) return fail(["No rows to import"]);
    const at = new Date().toISOString();
    for (const row of parsed.rows) {
      const party = snapshot.parties.find((p) => p.id === row.partyId)!;
      await store.updateParty({ ...party, openingBalancePaise: row.amountPaise });
    }
    await store.audit({
      actor: user.email,
      action: "opening.import",
      recordId: "opening",
      detail: { rows: parsed.rows.length, totalDr: parsed.totalDrPaise, totalCr: parsed.totalCrPaise },
      at,
    });
    revalidateAll();
    return { ok: true, message: `Imported ${parsed.rows.length} opening balances` };
  } catch (e) {
    return fail([errMessage(e)]);
  }
}

/* ------------------------------------------------------------- evidence */

export async function uploadEvidenceAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  // The form sends one "target" value shaped "bill:<id>", "payment:<id>" or "expense:<id>".
  const [targetType, targetId] = str(fd, "target").split(":") as [Attachment["targetType"], string];
  const category = str(fd, "category");
  // The file was uploaded directly (evidencePath), or is posted here by the file picker or camera input.
  const hasFile =
    str(fd, "evidencePath") !== "" || [fd.get("file"), fd.get("photo")].some((f) => f instanceof File && f.size > 0);

  const errors: string[] = [];
  if (!["bill", "payment", "expense"].includes(targetType)) errors.push("Choose what this file belongs to");
  if (!targetId) errors.push("Choose the bill, payment or expense");
  if (!(EVIDENCE_CATEGORIES as readonly string[]).includes(category)) errors.push("Choose a category");
  if (!hasFile) errors.push("Choose a file or take a photo");
  if (errors.length) return fail(errors);

  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const exists =
      targetType === "bill" ? snapshot.bills.some((b) => b.id === targetId)
      : targetType === "payment" ? snapshot.payments.some((p) => p.id === targetId)
      : snapshot.expenses.some((e) => e.id === targetId);
    if (!exists) return fail(["The bill, payment or expense was not found"]);

    const ev = await evidenceFromForm(store, fd, category);
    if (!ev) return fail(["Choose a file or take a photo"]);
    if (typeof ev === "string") return fail([ev]);
    await storeEvidence(store, user, targetType, targetId, ev);
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Evidence saved and linked to the entry" };
}

/** Evidence is never deleted. Attempts are recorded so the trail shows them. */
export async function attachmentDeleteAttemptAction(attachmentId: string): Promise<ActionState> {
  const user = await member();
  await getStore().audit({
    actor: user.email,
    action: "attachment.delete_attempt",
    recordId: attachmentId,
    detail: {},
    at: new Date().toISOString(),
  });
  return fail(["Evidence cannot be deleted. Add a note to the entry instead."]);
}

/* ------------------------------------------------------------- reminders */

/**
 * Logs a WhatsApp reminder that the operator opened on their phone. The next reminder is due three days later.
 */
export async function logReminderAction(partyId: string, amountPaise: number): Promise<ActionState> {
  const user = await member();
  if (!partyId || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) return fail(["Invalid reminder"]);
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const party = snapshot.parties.find((p) => p.id === partyId);
    if (!party) return fail(["Party not found"]);
    const sentAt = new Date().toISOString();
    await store.addReminder({ id: randomUUID(), partyId, sentAt, outstandingPaise: amountPaise, channel: "whatsapp" });
    await store.audit({ actor: user.email, action: "reminder.whatsapp", recordId: partyId, detail: { amount: amountPaise }, at: sentAt });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Reminder logged" };
}

/** Message text for a party's reminder, built on the server so the amount comes from the books. */
export async function buildReminderText(partyId: string, amountPaise: number, invoiceNumbers: string[]): Promise<string> {
  const store = getStore();
  const party = (await store.snapshot()).parties.find((p) => p.id === partyId);
  return reminderMessage({ partyName: party?.name ?? "", companyName: COMPANY.name, amountPaise, invoiceNumbers });
}

/* -------------------------------------------------------------------- ITC */

export async function recordItcAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await member();
  const billId = str(fd, "billId");
  const status = str(fd, "status") as ItcStatus;
  const note = str(fd, "note");
  if (!ITC_STATUSES.includes(status)) return fail(["Choose a result"]);
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const bill = snapshot.bills.find((b) => b.id === billId);
    if (!bill) return fail(["Bill not found"]);
    const updated = recordItcCheck(bill, status, todayIST(), note);
    await store.updateBill(updated);
    await store.audit({ actor: user.email, action: "itc.check", recordId: billId, detail: { status, note: updated.itcNote ?? null }, at: new Date().toISOString() });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "ITC result saved" };
}

/* ------------------------------------------------------------- money accounts */

const DEFAULT_ACCOUNTS: Array<{ name: string; kind: AccountKind; sanctionedLimitPaise?: number }> = [
  { name: "Savings account 1", kind: "savings" },
  { name: "Savings account 2", kind: "savings" },
  { name: "Cash", kind: "cash" },
  { name: "CC limit", kind: "cc_limit", sanctionedLimitPaise: 300000000 }, // ₹30,00,000 sanctioned
];

/** Admin creates or edits a money account: name, kind, opening balance, and whether it is in use. */
export async function saveAccountAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  const editId = str(fd, "id");
  const name = str(fd, "name");
  const kind = str(fd, "kind") as AccountKind;
  const side = str(fd, "openingSide");
  const openingRaw = str(fd, "openingAmount") || "0";
  const active = editId ? isOn(fd, "active") : true;
  const limitRaw = str(fd, "sanctionedLimit");

  const errors: string[] = [];
  if (!name) errors.push("Account name is required");
  if (!["savings", "cash", "cc_limit"].includes(kind)) errors.push("Choose savings, cash or CC limit");
  if (side !== "Dr" && side !== "Cr") errors.push("Choose Dr (money held) or Cr (owed)");
  let amount = 0;
  try {
    amount = parseRupeesToPaise(openingRaw);
  } catch (e) {
    errors.push(errMessage(e));
  }
  let sanctionedLimitPaise: number | undefined;
  if (kind === "cc_limit" && limitRaw) {
    try {
      sanctionedLimitPaise = parseRupeesToPaise(limitRaw);
    } catch (e) {
      errors.push(errMessage(e));
    }
  }
  if (errors.length) return fail(errors);

  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    const accounts = snapshot.accounts ?? [];
    if (accounts.some((a) => a.id !== editId && a.name.toLowerCase() === name.toLowerCase())) {
      return fail([`An account named "${name}" already exists`]);
    }
    const id = editId || randomUUID();
    const account: MoneyAccount = {
      id,
      name,
      kind,
      openingBalancePaise: side === "Cr" ? -amount : amount,
      active,
      sanctionedLimitPaise,
    };
    await store.upsertAccount(account);
    await store.audit({
      actor: user.email,
      action: editId ? "account.update" : "account.create",
      recordId: id,
      detail: { name, kind, opening: account.openingBalancePaise, active, sanctionedLimit: sanctionedLimitPaise ?? null },
      at: new Date().toISOString(),
    });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: editId ? "Account updated" : "Account added" };
}

/** Admin provisions the four default accounts: two savings, one cash, one credit card. Only when none exist. */
export async function seedAccountsAction(): Promise<ActionState> {
  const user = await requireAdmin(await getCurrentUser());
  try {
    const store = getStore();
    const snapshot = await store.snapshot();
    if ((snapshot.accounts ?? []).length > 0) return fail(["Accounts are already set up"]);
    for (const d of DEFAULT_ACCOUNTS) {
      await store.upsertAccount({ id: randomUUID(), name: d.name, kind: d.kind, openingBalancePaise: 0, active: true, sanctionedLimitPaise: d.sanctionedLimitPaise });
    }
    await store.audit({ actor: user.email, action: "account.seed", recordId: "accounts", detail: { count: DEFAULT_ACCOUNTS.length }, at: new Date().toISOString() });
  } catch (e) {
    return fail([errMessage(e)]);
  }
  revalidateAll();
  return { ok: true, message: "Four accounts set up: two savings, one cash, one credit card" };
}
