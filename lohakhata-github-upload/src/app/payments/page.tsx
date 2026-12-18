import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { todayIST } from "@/lib/domain/dates";
import { createPaymentAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { ReverseForm } from "@/components/ReverseForm";
import { DeleteButton } from "@/components/DeleteButton";
import { AccountSelect } from "@/components/AccountSelect";
import { ActionForm } from "@/components/ActionForm";
import { EntryExtras } from "@/components/EntryExtras";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const MODES = ["UPI", "NEFT", "RTGS", "IMPS", "Cheque", "Cash", "Other"] as const;
const STATUS_KEY = { approved: "status.approved", pending: "status.pending", rejected: "status.rejected", returned: "status.returned" } as const;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = makeT(lang);
  const kind = sp.kind === "payment" ? "payment" : "receipt";
  const isReceipt = kind === "receipt";
  const snapshot = await getStore().snapshot();
  const today = todayIST();
  const isAdmin = (await getCurrentUser())?.role === "admin";

  const eligible = snapshot.parties.filter((p) =>
    isReceipt ? p.type === "customer" || p.type === "both" : p.type === "supplier" || p.type === "both",
  );
  const rows = snapshot.payments
    .filter((p) => p.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date));
  const partyName = (id: string) => snapshot.parties.find((p) => p.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{isReceipt ? t("pay.receiptsTitle") : t("pay.paymentsTitle")}</h1>
        <p className="text-sm text-muted">
          {isReceipt
            ? "Money received from customers. Reduces receivables and increases the bank balance."
            : "Money paid to suppliers. Reduces payables and reduces the bank balance."}
        </p>
      </header>

      <Card title={isReceipt ? t("pay.recordReceipt") : t("pay.recordPayment")}>
        {eligible.length === 0 ? (
          <Empty>
            Add a {isReceipt ? "customer" : "supplier"} first in <a className="text-accent underline" href="/parties">{t("nav.parties")}</a>.
          </Empty>
        ) : (
          <ActionForm action={createPaymentAction} lang={lang} submitLabel={isReceipt ? t("pay.saveReceipt") : t("pay.savePayment")}>
            <input type="hidden" name="kind" value={kind} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={isReceipt ? t("bills.customer") : t("bills.supplier")}>
                <select name="partyId" required defaultValue="" className={inputClass}>
                  <option value="" disabled>
                    Choose…
                  </option>
                  {eligible.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`${t("common.amount")} (₹)`}>
                <input name="amount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
              </Field>
              <Field label={t("common.date")}>
                <input name="date" type="date" required defaultValue={today} className={inputClass} />
              </Field>
              <Field label={t("common.mode")}>
                <select name="mode" defaultValue="UPI" className={inputClass}>
                  {MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("pay.utr")} hint="Bank reference. A repeated UTR is rejected.">
                <input name="utr" className={`${inputClass} font-mono`} placeholder="e.g. 412345678901" />
              </Field>
            </div>
            <AccountSelect accounts={snapshot.accounts ?? []} />
            <EntryExtras lang={lang} descriptionHint={isReceipt ? "What the money is for, e.g. part payment against INV-0412" : "What the money paid is for, e.g. freight for March invoices"} />
          </ActionForm>
        )}
      </Card>

      <Card title={`${isReceipt ? t("pay.receiptsTitle") : t("pay.paymentsTitle")} (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{t("pay.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{isReceipt ? t("bills.customer") : t("bills.supplier")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.mode")}</th>
                  <th className="py-2 pr-3">UTR</th>
                  <th className="py-2 pr-3">{t("common.status")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.amount")}</th>
                  {isAdmin ? <th className="py-2 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{p.date}</td>
                    <td className="py-2 pr-3">
                      <a className="text-accent underline" href={`/parties/${p.partyId}`}>
                        {partyName(p.partyId)}
                      </a>
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted">{p.description ?? "—"}</td>
                    <td className="py-2 pr-3">{p.mode}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{p.utr ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">
                      {p.reversalOf ? t("status.reversal") : t(STATUS_KEY[p.approval as keyof typeof STATUS_KEY] ?? "status.pending")}
                    </td>
                    <td className={`py-2 pr-3 text-right tabular-nums ${isReceipt ? "text-receipt" : "text-payment"}`}>
                      {formatINR(p.amountPaise)} {isReceipt ? "Cr" : "Dr"}
                    </td>
                    {isAdmin ? (
                      <td className="py-2 text-right">
                        <div className="flex flex-col items-end gap-2">
                          {p.approval === "approved" && !p.reversalOf && !snapshot.payments.some((x) => x.reversalOf === p.id) ? (
                            <>
                              <a className="rounded-md border border-control px-2 py-1 text-xs text-accent" href={`/edit/payment/${p.id}`}>
                                Edit
                              </a>
                              <ReverseForm kind="payment" id={p.id} />
                            </>
                          ) : null}
                          {p.reversalOf || snapshot.payments.some((x) => x.reversalOf === p.id) ? null : (
                            <DeleteButton kind="payment" id={p.id} />
                          )}
                        </div>
                      </td>
                    ) : null}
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
