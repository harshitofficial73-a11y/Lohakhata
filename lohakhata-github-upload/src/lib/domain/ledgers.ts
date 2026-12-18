import { buildJournal } from "./reports";
import { balanceOf, type JournalLine } from "./ledger";
import type { Paise } from "./money";
import type { DataSnapshot } from "./types";

export interface LedgerRow {
  date: string;
  particulars: string; // what the entry is, e.g. "Sales INV-0412"
  description?: string; // what the user typed on the entry
  debitPaise: Paise;
  creditPaise: Paise;
  balancePaise: Paise; // running balance: positive = Dr, negative = Cr
  voucherId: string;
  mode?: string; // payment mode, when the entry has one
}

/** Plain-language label for each voucher, so ledgers can say what each line is. */
export function voucherLabels(snapshot: DataSnapshot): Map<string, { label: string; description?: string; mode?: string }> {
  const map = new Map<string, { label: string; description?: string; mode?: string }>();
  for (const b of snapshot.bills) {
    map.set(b.id, { label: `${b.kind === "sale" ? "Sales" : "Purchase"} ${b.number}`, description: b.description });
  }
  for (const p of snapshot.payments) {
    const base = p.kind === "receipt" ? "Receipt" : "Payment";
    const reversed = p.reversalOf ? " (reversal)" : "";
    map.set(p.id, { label: `${base}${reversed}${p.utr ? ` · UTR ${p.utr}` : ""}`, description: p.description, mode: p.mode });
  }
  for (const e of snapshot.expenses) {
    map.set(e.id, { label: `Expense · ${e.category} · ${e.payee}`, description: e.note, mode: e.mode });
  }
  return map;
}

/** Ledger lines for one party, oldest first, with a running balance. Only approved entries appear. */
export function partyLedger(snapshot: DataSnapshot, partyId: string): LedgerRow[] {
  const labels = voucherLabels(snapshot);
  const lines = buildJournal(snapshot).filter((l) => l.partyId === partyId && (l.account === "DEBTORS" || l.account === "CREDITORS"));
  return toRows(lines, labels);
}

/** Bank account ledger: every approved entry that moves money through the Bank account. */
export function bankLedger(snapshot: DataSnapshot): LedgerRow[] {
  const labels = voucherLabels(snapshot);
  const lines = buildJournal(snapshot).filter((l) => l.account === "BANK");
  return toRows(lines, labels);
}

function toRows(lines: JournalLine[], labels: Map<string, { label: string; description?: string; mode?: string }>): LedgerRow[] {
  const sorted = [...lines].sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  return sorted.map((l) => {
    running += l.debitPaise - l.creditPaise;
    const isOpening = l.voucherId.startsWith("opening-");
    const info = labels.get(l.voucherId) ?? { label: "Entry" };
    return {
      date: l.date,
      particulars: isOpening ? "Opening balance" : info.label,
      description: info.description,
      debitPaise: l.debitPaise,
      creditPaise: l.creditPaise,
      balancePaise: running,
      voucherId: l.voucherId,
      mode: info.mode,
    };
  });
}

/** Net balance of a party from approved entries: positive = they owe you (Dr), negative = you owe them (Cr). */
export function partyBalance(snapshot: DataSnapshot, partyId: string): Paise {
  const lines = buildJournal(snapshot);
  return balanceOf(lines, "DEBTORS", partyId) + balanceOf(lines, "CREDITORS", partyId);
}

/** The account that old entries without an account belong to: the first active savings account. */
export function defaultAccountId(snapshot: DataSnapshot): string | undefined {
  const accounts = snapshot.accounts ?? [];
  return accounts.find((a) => a.kind === "savings" && a.active)?.id ?? accounts.find((a) => a.active)?.id;
}

/** Bank lines that belong to one money account. */
function accountLines(snapshot: DataSnapshot, accountId: string): JournalLine[] {
  const fallback = defaultAccountId(snapshot);
  return buildJournal(snapshot).filter((l) => l.account === "BANK" && (l.moneyAccountId ?? fallback) === accountId);
}

/** Ledger of one money account, with its opening balance as the first row. */
export function accountLedger(snapshot: DataSnapshot, accountId: string): LedgerRow[] {
  const labels = voucherLabels(snapshot);
  return toRows(accountLines(snapshot, accountId), labels);
}

/** Closing balance of one money account: positive = held (Dr), negative = owed (Cr). */
export function accountBalance(snapshot: DataSnapshot, accountId: string): Paise {
  return accountLines(snapshot, accountId).reduce((sum, l) => sum + l.debitPaise - l.creditPaise, 0);
}

/** CC limit: sanctioned limit minus the amount currently owed (Cr). Null when no limit is set. */
export function availableLimit(snapshot: DataSnapshot, accountId: string): number | null {
  const account = (snapshot.accounts ?? []).find((a) => a.id === accountId);
  if (!account || account.sanctionedLimitPaise == null) return null;
  const owed = Math.max(0, -accountBalance(snapshot, accountId));
  return account.sanctionedLimitPaise - owed;
}
