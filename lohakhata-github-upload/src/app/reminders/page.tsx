import { getStore } from "@/lib/store";
import { openItemsByParty, toOutstandingSummary } from "@/lib/domain/reports";
import { buildReminders, reminderMessage, whatsappLink, REMINDER_INTERVAL_DAYS } from "@/lib/domain/reminders";
import { formatINR } from "@/lib/domain/money";
import { todayIST } from "@/lib/domain/dates";
import { COMPANY } from "@/config/company";
import { Card, Empty, Kpi } from "@/components/ui";
import { ReminderLink } from "@/components/ReminderLink";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const today = todayIST();
  const snapshot = await getStore().snapshot();
  const open = openItemsByParty(snapshot, "customer");
  const items = buildReminders({
    parties: snapshot.parties,
    outstanding: toOutstandingSummary(open),
    reminders: snapshot.reminders,
    today,
  });

  const dueNow = items.filter((i) => i.isDue);
  const scheduled = items.filter((i) => !i.isDue);

  // The WhatsApp message is built from the books, so the amount and invoices always match the ledger.
  const rows = items.map((i) => {
    const message = reminderMessage({
      partyName: i.partyName,
      companyName: COMPANY.name,
      amountPaise: i.outstandingPaise,
      invoiceNumbers: i.invoiceNumbers,
    });
    return { ...i, href: i.phone ? whatsappLink(i.phone, message) : null };
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Payment reminders</h1>
        <p className="text-sm text-muted">
          Overdue customers are due a reminder every {REMINDER_INTERVAL_DAYS} days until their balance is cleared.
          Each button opens WhatsApp on this phone with the message filled in. Press send in WhatsApp to deliver it.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi label="Due today" value={dueNow.length} tone="pending" />
        <Kpi label="Scheduled" value={scheduled.length} hint={`Next in ${REMINDER_INTERVAL_DAYS} days cycle`} />
        <Kpi
          label="Overdue total"
          value={formatINR(items.reduce((s, i) => s + i.outstandingPaise, 0))}
          tone="in"
        />
      </section>

      <Card title={`Overdue customers (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>No overdue customer balances. Nothing to chase today.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3 text-right">Overdue</th>
                  <th className="py-2 pr-3 text-right">Days late</th>
                  <th className="py-2 pr-3">Invoices</th>
                  <th className="py-2 pr-3">Last reminder</th>
                  <th className="py-2 pr-3">Next</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((r) => (
                  <tr key={r.partyId}>
                    <td className="py-2 pr-3">{r.partyName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-receipt">{formatINR(r.outstandingPaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.daysOverdue}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{r.invoiceNumbers.slice(0, 3).join(", ")}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{r.lastSentOn ?? "Never"}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{r.isDue ? <span className="text-pending">Due now</span> : r.nextDueOn}</td>
                    <td className="py-2 text-right">
                      {r.href ? (
                        <ReminderLink href={r.href} partyId={r.partyId} amountPaise={r.outstandingPaise} />
                      ) : (
                        <span className="text-xs text-pending">Add phone in Parties</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
