import Link from "next/link";
import { getStore } from "@/lib/store";
import { buildDashboard } from "@/lib/domain/reports";
import { financialYearOf, todayIST } from "@/lib/domain/dates";
import { formatINR } from "@/lib/domain/money";
import { ITC_STATUS_LABEL } from "@/lib/domain/itc";
import { Card, Kpi, BarList, Empty, Money } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const lakh = (paise: number) => formatINR(paise);

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = makeT(lang);
  const today = todayIST();
  const snapshot = await getStore().snapshot();
  const currentFy = financialYearOf(today);
  const fy = sp.fy ?? currentFy;
  const fys = [...new Set([currentFy, ...snapshot.bills.map((b) => b.fy)])].sort().reverse();
  const d = buildDashboard(snapshot, today, fy);

  const hasData = snapshot.bills.length + snapshot.payments.length + snapshot.parties.length > 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("dash.title")}</h1>
          <p className="text-sm text-muted">{t("dash.subtitle")}</p>
        </div>
        <form method="get" className="flex items-end gap-2">
          <label className="text-sm">
            <span className="mb-1 block text-muted">{t("dash.fy")}</span>
            <select name="fy" defaultValue={fy} className="rounded-md border border-control bg-card px-3 py-2 text-sm">
              {fys.map((f) => (
                <option key={f} value={f}>
                  FY {f}
                </option>
              ))}
            </select>
          </label>
          <button className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white">{t("dash.apply")}</button>
        </form>
      </header>

      {!hasData ? (
        <Empty>
          {t("dash.empty")}
        </Empty>
      ) : null}

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={t("dash.salesTaxable")} value={lakh(d.salesPaise)} hint={`FY ${fy}`} tone="in" />
        <Kpi label={t("dash.purchasesTaxable")} value={lakh(d.purchasesPaise)} hint={`FY ${fy}`} tone="out" />
        <Kpi label={t("dash.grossProfit")} value={<Money paise={d.grossProfitPaise} signed />} hint="Sales less purchases" />
        <Kpi label={t("dash.netProfit")} value={<Money paise={d.netProfitPaise} signed />} hint={`After ${lakh(d.expensesPaise)} of expenses`} />
        <Kpi label={t("dash.pendingApprovals")} value={d.pendingApprovals} hint="Waiting for an admin" tone="pending" />
        <Kpi label={t("dash.bankBalance")} value={<Money paise={d.bankPaise} signed />} hint="All accounts (posted)" />
        <Kpi label={t("dash.receivables")} value={lakh(d.receivablesPaise)} hint="Customers owe you" tone="in" />
        <Kpi label={t("dash.payables")} value={lakh(d.payablesPaise)} hint="You owe suppliers" tone="out" />
        <Kpi label={t("dash.remindersDue")} value={d.remindersDueCount} hint="Customers to chase today" tone="pending" />
        <Kpi label={t("dash.itcAtRisk")} value={lakh(d.itcAtRiskPaise)} hint="Not available or mismatched" tone="out" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("dash.monthly")} action={<span className="text-xs text-muted">taxable value</span>}>
          {d.monthly.length === 0 ? (
            <Empty>No bills in this year yet.</Empty>
          ) : (
            <div className="space-y-5">
              <div>
                <h3 className="mb-2 text-xs font-medium uppercase text-muted">Sales</h3>
                <BarList
                  rows={d.monthly.map((m) => ({ label: m.month, value: m.salesPaise, tone: "in" as const }))}
                  format={lakh}
                />
              </div>
              <div>
                <h3 className="mb-2 text-xs font-medium uppercase text-muted">Purchases</h3>
                <BarList
                  rows={d.monthly.map((m) => ({ label: m.month, value: m.purchasesPaise, tone: "out" as const }))}
                  format={lakh}
                />
              </div>
            </div>
          )}
        </Card>

        <Card title={t("dash.ageing")} action={<Link href="/reminders" className="text-sm text-accent">Reminders</Link>}>
          <BarList
            rows={(Object.entries(d.ageingReceivables) as Array<[string, number]>).map(([label, value]) => ({
              label: `${label} days`,
              value,
              tone: label === "90+" ? ("out" as const) : ("in" as const),
            }))}
            format={lakh}
          />
          <p className="mt-3 text-xs text-muted">Days past due date, across all customers.</p>
        </Card>

        <Card title={t("dash.pendingCustomer")} action={<Link href="/reminders" className="text-sm text-accent">Open reminders</Link>}>
          {d.customerOutstanding.length === 0 ? (
            <Empty>No customer balances outstanding.</Empty>
          ) : (
            <ul className="divide-y divide-subtle text-sm">
              {d.customerOutstanding.slice(0, 8).map((c) => (
                <li key={c.partyName} className="flex justify-between py-2">
                  <span>{c.partyName}</span>
                  <span className="tabular-nums text-receipt">{lakh(c.outstandingPaise)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t("dash.itcPosition")} action={<Link href="/itc" className="text-sm text-accent">ITC tracker</Link>}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-muted">{ITC_STATUS_LABEL.available}</dt>
              <dd className="tabular-nums text-receipt">{lakh(d.itc.available)}</dd>
            </div>
            <div>
              <dt className="text-muted">{ITC_STATUS_LABEL.unchecked}</dt>
              <dd className="tabular-nums text-pending">{lakh(d.itc.unchecked)}</dd>
            </div>
            <div>
              <dt className="text-muted">{ITC_STATUS_LABEL.not_available}</dt>
              <dd className="tabular-nums text-payment">{lakh(d.itc.notAvailable)}</dd>
            </div>
            <div>
              <dt className="text-muted">{ITC_STATUS_LABEL.mismatch}</dt>
              <dd className="tabular-nums text-payment">{lakh(d.itc.mismatch)}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Supplier bill upload record" className="lg:col-span-2" action={<Link href="/itc" className="text-sm text-accent">Check bills</Link>}>
          {d.supplierScores.length === 0 ? (
            <Empty>No purchase bills yet. Each supplier's record appears here once their bills are entered.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-3">Supplier</th>
                    <th className="py-2 pr-3 text-right">Bills</th>
                    <th className="py-2 pr-3 text-right">On portal</th>
                    <th className="py-2 pr-3 text-right">Not on portal</th>
                    <th className="py-2 pr-3 text-right">Mismatch</th>
                    <th className="py-2 pr-3 text-right">Not checked</th>
                    <th className="py-2 text-right">Upload rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {d.supplierScores.map((s) => (
                    <tr key={s.partyId}>
                      <td className="py-2 pr-3">{s.partyName}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{s.invoices}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-receipt">{s.available}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-payment">{s.notAvailable}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-payment">{s.mismatch}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-muted">{s.unchecked}</td>
                      <td className="py-2 text-right tabular-nums">
                        {s.uploadRatePct === null ? <span className="text-muted">—</span> : `${s.uploadRatePct}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
