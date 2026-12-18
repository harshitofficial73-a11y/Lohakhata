import Link from "next/link";
import { getStore } from "@/lib/store";
import { formatINR, drCr } from "@/lib/domain/money";
import { accountBalance, accountLedger, bankLedger, defaultAccountId } from "@/lib/domain/ledgers";
import { Card, Empty, Kpi } from "@/components/ui";
import { availableLimit } from "@/lib/domain/ledgers";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const KIND_LABEL = { savings: "Savings", cash: "Cash", cc_limit: "CC limit" } as const;

export default async function BankPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = makeT(lang);
  const snapshot = await getStore().snapshot();
  const accounts = snapshot.accounts ?? [];
  const selected = accounts.find((a) => a.id === sp.account) ?? accounts.find((a) => a.id === defaultAccountId(snapshot));

  // Before accounts are set up, the ledger shows every bank movement together.
  const rows = selected ? accountLedger(snapshot, selected.id) : bankLedger(snapshot);
  const moneyIn = rows.reduce((sum, r) => sum + r.debitPaise, 0);
  const moneyOut = rows.reduce((sum, r) => sum + r.creditPaise, 0);
  const closing = rows.length ? rows[rows.length - 1].balancePaise : 0;
  const allTotal = accounts.reduce((sum, a) => sum + accountBalance(snapshot, a.id), 0);
  const closingText = (paise: number) => (paise === 0 ? formatINR(0) : `${formatINR(Math.abs(paise))} ${drCr(paise)}`);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{selected ? `${selected.name} ledger` : t("bank.title")}</h1>
        <p className="text-sm text-muted">{t("bank.subtitle")}</p>
      </header>

      {accounts.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {accounts.map((a) => (
            <Link
              key={a.id}
              href={`/bank?account=${a.id}`}
              className={`rounded-lg border px-3 py-2 text-sm ${a.id === selected?.id ? "border-accent bg-accent/10 font-medium" : "border-control"}`}
            >
              <span className="block">{a.name}</span>
              <span className="block text-xs text-muted">
                {KIND_LABEL[a.kind]} · {closingText(accountBalance(snapshot, a.id))}
              </span>
            </Link>
          ))}
          <div className="rounded-lg border border-subtle px-3 py-2 text-sm">
            <span className="block">All accounts</span>
            <span className="block text-xs text-muted">{closingText(allTotal)}</span>
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-control/60 p-3 text-sm text-muted">
          Accounts are not set up yet, so this shows every bank movement together. Set up the savings accounts, cash and credit card on the Accounts page.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <Kpi label={t("bank.moneyIn")} value={formatINR(moneyIn)} tone="in" />
        <Kpi label={t("bank.moneyOut")} value={formatINR(moneyOut)} tone="out" />
        <Kpi
          label={t("bank.closing")}
          value={closingText(closing)}
          hint={
            selected?.kind === "cc_limit"
              ? selected.sanctionedLimitPaise != null
                ? `Limit ${formatINR(selected.sanctionedLimitPaise)} · available ${formatINR(availableLimit(snapshot, selected.id) ?? 0)}`
                : "Cr means the amount owed to the bank"
              : undefined
          }
        />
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
