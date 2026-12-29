import Link from "next/link";
import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { todayIST } from "@/lib/domain/dates";
import { formatINR } from "@/lib/domain/money";
import { Card, Empty } from "@/components/ui";
import type { AuditRow } from "@/lib/domain/types";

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

/** Short summary of what a record was, from the fields the audit kept. */
function summary(r: AuditRow): string {
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const record = (d.record ?? d) as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof record.number === "string") parts.push(`No. ${record.number}`);
  if (typeof record.name === "string") parts.push(record.name);
  if (typeof record.payee === "string") parts.push(record.payee);
  if (typeof record.category === "string") parts.push(record.category);
  if (typeof record.remark === "string" && record.remark) parts.push(`remark: ${record.remark}`);
  if (typeof record.reason === "string" && record.reason) parts.push(`reason: ${record.reason}`);
  const amount = record.totalPaise ?? record.amountPaise ?? record.opening;
  if (typeof amount === "number") parts.push(formatINR(Math.abs(amount)));
  return parts.length ? parts.join(" · ") : JSON.stringify(d).slice(0, 140);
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
  const rows = (await getStore().listAudit(2000)).filter((r) => dayOf(r.at) === day);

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
                      <td className="py-2 text-muted">{summary(r)}</td>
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
