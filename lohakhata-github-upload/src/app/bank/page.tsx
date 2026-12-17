import { getStore } from "@/lib/store";
import { formatINR, drCr } from "@/lib/domain/money";
import { bankLedger } from "@/lib/domain/ledgers";
import { Card, Empty, Kpi } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function BankPage() {
  const lang = await getLang();
  const t = makeT(lang);
  const snapshot = await getStore().snapshot();
  const rows = bankLedger(snapshot);
  const moneyIn = rows.reduce((sum, r) => sum + r.debitPaise, 0);
  const moneyOut = rows.reduce((sum, r) => sum + r.creditPaise, 0);
  const closing = rows.length ? rows[rows.length - 1].balancePaise : 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("bank.title")}</h1>
        <p className="text-sm text-muted">{t("bank.subtitle")}</p>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <Kpi label={t("bank.moneyIn")} value={formatINR(moneyIn)} tone="in" />
        <Kpi label={t("bank.moneyOut")} value={formatINR(moneyOut)} tone="out" />
        <Kpi label={t("bank.closing")} value={closing === 0 ? formatINR(0) : `${formatINR(Math.abs(closing))} ${drCr(closing)}`} />
      </div>

      <Card title={`${t("bank.transactions")} (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{t("bank.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("common.particulars")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.mode")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.in")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.out")}</th>
                  <th className="py-2 text-right">{t("common.balance")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((r, i) => (
                  <tr key={`${r.voucherId}-${i}`}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{r.date}</td>
                    <td className="py-2 pr-3">{r.particulars}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{r.description ?? "—"}</td>
                    <td className="py-2 pr-3">{r.mode === "Cash" ? t("bank.cash") : (r.mode ?? "—")}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-receipt">{r.debitPaise ? formatINR(r.debitPaise) : ""}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-payment">{r.creditPaise ? formatINR(r.creditPaise) : ""}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">{`${formatINR(Math.abs(r.balancePaise))} ${drCr(r.balancePaise)}`}</td>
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
