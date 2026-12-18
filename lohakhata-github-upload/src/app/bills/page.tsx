import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { addDays, todayIST } from "@/lib/domain/dates";
import { ITC_STATUS_LABEL } from "@/lib/domain/itc";
import { createBillAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { EntryExtras } from "@/components/EntryExtras";
import { DeleteButton } from "@/components/DeleteButton";
import { BillAmountFields } from "@/components/BillAmountFields";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { DEFAULT_GST_RATE } from "@/config/company";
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
            </div>
            <BillAmountFields
              defaultRate={DEFAULT_GST_RATE}
              taxableLabel={t("bills.taxable")}
              gstLabel={t("bills.gstRate")}
              interStateLabel={t("bills.interState")}
            />
            {isSale ? (
              <Field label="Delivery location (optional)" hint="Free text, e.g. Plot 14, MIDC Bhosari, Pune">
                <input name="deliveryLocation" className={inputClass} placeholder="Where the goods were delivered" />
              </Field>
            ) : null}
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
                  {isAdmin ? <th className="py-2 text-right">Admin</th> : null}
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
                    <td className="py-2 pr-3 text-xs text-muted">
                      {b.description ?? "—"}
                      {b.deliveryLocation ? <div>Delivered to: {b.deliveryLocation}</div> : null}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{b.dueDate}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.taxablePaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.cgstPaise + b.sgstPaise + b.igstPaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.totalPaise)}</td>
                    <td className="py-2 pr-3 text-xs">{t(STATUS_KEY[b.approval as keyof typeof STATUS_KEY] ?? "status.pending")}</td>
                    {isSale ? null : <td className="py-2 text-xs">{ITC_STATUS_LABEL[b.itcStatus ?? "unchecked"]}</td>}
                    {isAdmin ? (
                      <td className="py-2 text-right">
                        <div className="flex flex-col items-end gap-2">
                          <a className="rounded-md border border-control px-2 py-1 text-xs text-accent" href={`/edit/bill/${b.id}`}>
                            Edit
                          </a>
                          <DeleteButton kind="bill" id={b.id} />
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
