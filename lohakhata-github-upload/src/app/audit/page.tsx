import Link from "next/link";
import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { todayIST } from "@/lib/domain/dates";
import { formatINR } from "@/lib/domain/money";
import { Card, Empty } from "@/components/ui";
import type { AuditRow, DataSnapshot } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

const NOUN: Record<string, string> = {
  bill: "Bill",
  payment: "Payment",
  expense: "Expense",
  party: "Party",
  account: "Account",
  attachment: "File",
  reminder: "Reminder",
  itc: "ITC check",
  opening: "Opening balance",
  accounts: "Accounts",
};
const VERB: Record<string, string> = {
  create: "entered",
  update: "changed",
  delete: "deleted",
  approve: "approved",
  reject: "rejected",
  returned: "returned",
  return: "returned",
  reverse: "reversed",
  upload: "uploaded",
  seed: "set up",
  check: "checked",
  whatsapp: "sent on WhatsApp",
};

/** "bill.create" -> "Bill entered". Unknown actions fall back to the raw name. */
function actionLabel(action: string): string {
  const [noun, verb] = action.split(".");
  if (!noun || !verb) return action;
  return `${NOUN[noun] ?? noun} ${VERB[verb] ?? verb}`;
}

/** Looks up what a record is today, so the history shows names and amounts, not just ids. */
function describe(snap: DataSnapshot, id: string): string | null {
  const party = (pid: string) => snap.parties.find((p) => p.id === pid)?.name ?? "Unknown party";
  const bill = snap.bills.find((b) => b.id === id);
  if (bill) {
    const kind = bill.kind === "sale" ? "Sales bill" : "Purchase bill";
    return `${kind} No. ${bill.number} · ${party(bill.partyId)} · ${formatINR(bill.totalPaise)}`;
  }
  const payment = snap.payments.find((p) => p.id === id);
  if (payment) {
    const kind = payment.kind === "receipt" ? "Receipt" : "Payment";
    return `${kind} · ${party(payment.partyId)} · ${formatINR(payment.amountPaise)} · ${payment.date}`;
  }
  const expense = snap.expenses.find((e) => e.id === id);
  if (expense) return `${expense.category} · ${expense.payee} · ${formatINR(expense.amountPaise)} · ${expense.date}`;
  const partyRow = snap.parties.find((p) => p.id === id);
  if (partyRow) return `${partyRow.name} (${partyRow.type})`;
  const account = (snap.accounts ?? []).find((a) => a.id === id);
  if (account) return account.name;
  return null;
}

/** What the action touched: the record now, or from the audit if it was deleted, or the file's entry. */
function summary(snap: DataSnapshot, r: AuditRow): string {
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const now = describe(snap, r.recordId);
  if (now) return now;
  // Deleted records keep their details in the audit.
  const record = (d.record ?? null) as Record<string, unknown> | null;
  if (record) {
    const parts: string[] = [];
    if (typeof record.number === "string") parts.push(`No. ${record.number}`);
    if (typeof record.name === "string") parts.push(record.name);
    if (typeof record.payee === "string") parts.push(record.payee);
    if (typeof record.category === "string") parts.push(record.category);
    const amount = record.totalPaise ?? record.amountPaise;
    if (typeof amount === "number") parts.push(formatINR(Math.abs(amount)));
    if (parts.length) return `${parts.join(" · ")} (deleted)`;
  }
  // A file upload points at the entry it belongs to.
  if (typeof d.targetId === "string") {
    const target = describe(snap, d.targetId);
    if (target) return `${typeof d.targetType === "string" ? d.targetType : "Entry"}: ${target}`;
  }
  const extra: string[] = [];
  if (typeof d.remark === "string" && d.remark) extra.push(`remark: ${d.remark}`);
  if (typeof d.reason === "string" && d.reason) extra.push(`reason: ${d.reason}`);
  if (typeof d.name === "string") extra.push(d.name);
  return extra.length ? extra.join(" · ") : "Record no longer exists";
}

/** The calendar day (YYYY-MM-DD, Indian time) an audit row was made. */
const dayOf = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") {
    return (
      <Card title="History">
        <Empty>Only an admin can view the history.</Empty>
      </Card>
    );
  }
  const sp = await searchParams;
  const today = todayIST();
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;
  const store = getStore();
  const snap = await store.snapshot();
  const rows = (await store.listAudit(2000)).filter((r) => dayOf(r.at) === day);

  // Count by person and action for the day.
  const byWho = new Map<string, number>();
  for (const r of rows) byWho.set(r.actor, (byWho.get(r.actor) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">History</h1>
          <p className="text-sm text-muted">
            Everything entered, changed or approved, by day. Entries cannot be edited or deleted from here.
          </p>
        </div>
        <div className="flex items-end gap-2 text-sm">
          <Link href={`/audit?day=${shiftDay(day, -1)}`} className="rounded-md border border-control px-3 py-2">
            ← Previous day
          </Link>
          <form method="get" className="flex items-end gap-2">
            <input type="date" name="day" defaultValue={day} className="rounded-md border border-control bg-card px-3 py-2" />
            <button className="rounded-md bg-accent px-3 py-2 font-medium text-white">Show</button>
          </form>
          {day < today ? (
            <Link href={`/audit?day=${shiftDay(day, 1)}`} className="rounded-md border border-control px-3 py-2">
              Next day →
            </Link>
          ) : null}
          {day !== today ? (
            <Link href="/audit" className="rounded-md border border-control px-3 py-2">
              Today
            </Link>
          ) : null}
        </div>
      </header>

      <Card title={`${day === today ? "Today" : day} · ${rows.length} ${rows.length === 1 ? "action" : "actions"}`}>
        {rows.length === 0 ? (
          <Empty>No actions on this day.</Empty>
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">
              By person: {[...byWho.entries()].map(([who, n]) => `${who} (${n})`).join(" · ")}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Who</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2">What</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap py-2 pr-3 tabular-nums">
                        {new Date(r.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="py-2 pr-3">{r.actor}</td>
                      <td className="py-2 pr-3 font-medium">{actionLabel(r.action)}</td>
                      <td className="py-2 text-muted">{summary(snap, r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
