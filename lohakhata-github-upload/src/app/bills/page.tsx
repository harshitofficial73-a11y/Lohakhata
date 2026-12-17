import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { addDays, todayIST } from "@/lib/domain/dates";
import { ITC_STATUS_LABEL } from "@/lib/domain/itc";
import { createBillAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { EntryExtras } from "@/components/EntryExtras";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { GST_RATES, DEFAULT_GST_RATE } from "@/config/company";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const STATUS_KEY = { approved: "status.approved", pending: "status.pending", rejected: "status.rejected", returned: "status.returned" } as const;

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = makeT(lang);
  const kind = sp.kind === "purchase" ? "purchase" : "sale";
  const isSale = kind === "sale";
  const snapshot = await getStore().snapshot();
  const today = todayIST();
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";

  const eligibleParties = snapshot.parties.filter((p) =>
    isSale ? p.type === "customer" || p.type === "both" : p.type === "supplier" || p.type === "both",
  );
  const bills = snapshot.bills
    .filter((b) => b.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  const partyName = (id: string) => snapshot.parties.find((p) => p.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{isSale ? t("bills.salesTitle") : t("bills.purchaseTitle")}</h1>
        <p className="text-sm text-muted">
          {isSale
            ? "Sales invoices to customers. Each one adds to receivables and output GST once approved."
            : "Supplier invoices. Each one adds to payables and input GST once approved. Check ITC on the GST portal in the ITC tracker."}
          {isAdmin ? null : " Your entries wait for admin approval before they reach the books."}
        </p>
      </header>

      <Card title={isSale ? t("bills.newSale") : t("bills.newPurchase")}>
        {eligibleParties.length === 0 ? (
          <Empty>
            Add a {isSale ? "customer" : "supplier"} first in <a className="text-accent underline" href="/parties">{t("nav.parties")}</a>.
          </Empty>
        ) : (
          <ActionForm
            action={createBillAction}
            lang={lang}
            submitLabel={isAdmin ? (isSale ? t("bills.saveSale") : t("bills.savePurchase")) : t("bills.submitApproval")}
          >
            <input type="hidden" name="kind" value={kind} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={isSale ? t("bills.customer") : t("bills.supplier")}>
                <select name="partyId" required className={inputClass} defaultValue="">
                  <option value="" disabled>
                    Choose…
                  </option>
                  {eligibleParties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={isSale ? t("bills.invoiceNo") : t("bills.supplierInvoiceNo")}>
                <input name="number" required className={inputClass} placeholder="As printed on the bill" />
              </Field>
              <Field label={t("bills.invoiceDate")}>
                <input name="date" type="date" required defaultValue={today} className={inputClass} />
              </Field>
              <Field label={t("bills.dueDate")}>
                <input name="dueDate" type="date" required defaultValue={addDays(today, 30)} className={inputClass} />
              </Field>
              <Field label={t("bills.taxable")} hint="Before GST. Indian format is fine, e.g. 1,25,000">
                <input name="taxable" required inputMode="decimal" className={inputClass} placeholder="0.00" />
              </Field>
              <Field label={t("bills.gstRate")}>
                <select name="gstRate" defaultValue={String(DEFAULT_GST_RATE)} className={inputClass}>
                  {GST_RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="interState" className="h-5 w-5 accent-accent md:h-4 md:w-4" />
              {t("bills.interState")}
            </label>
            <EntryExtras lang={lang} descriptionHint={isSale ? "What was sold, e.g. MS plates 12 mm, 3 tonnes" : "What was bought, e.g. HR coil 2 mm, 5 tonnes"} />
          </ActionForm>
        )}
      </Card>

      <Card title={`${isSale ? t("nav.salesBills") : t("nav.purchaseBills")} (${bills.length})`}>
        {bills.length === 0 ? (
          <Empty>{t("bills.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("common.number")}</th>
                  <th className="py-2 pr-3">{isSale ? t("bills.customer") : t("bills.supplier")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.due")}</th>
                  <th className="py-2 pr-3 text-right">{t("bills.taxableCol")}</th>
                  <th className="py-2 pr-3 text-right">{t("bills.gstCol")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.total")}</th>
                  <th className="py-2 pr-3">{t("common.status")}</th>
                  {isSale ? null : <th className="py-2">{t("bills.itc")}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{b.date}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{b.number}</td>
                    <td className="py-2 pr-3">
                      <a className="text-accent underline" href={`/parties/${b.partyId}`}>
                        {partyName(b.partyId)}
                      </a>
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted">{b.description ?? "—"}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{b.dueDate}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.taxablePaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.cgstPaise + b.sgstPaise + b.igstPaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.totalPaise)}</td>
                    <td className="py-2 pr-3 text-xs">{t(STATUS_KEY[b.approval as keyof typeof STATUS_KEY] ?? "status.pending")}</td>
                    {isSale ? null : <td className="py-2 text-xs">{ITC_STATUS_LABEL[b.itcStatus ?? "unchecked"]}</td>}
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
