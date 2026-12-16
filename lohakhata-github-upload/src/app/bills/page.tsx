import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { addDays, todayIST } from "@/lib/domain/dates";
import { ITC_STATUS_LABEL } from "@/lib/domain/itc";
import { createBillAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { GST_RATES, DEFAULT_GST_RATE } from "@/config/company";

export const dynamic = "force-dynamic";

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const sp = await searchParams;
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
        <h1 className="text-2xl font-semibold">{isSale ? "Sales bills" : "Purchase bills"}</h1>
        <p className="text-sm text-muted">
          {isSale
            ? "Sales invoices to customers. Each one adds to receivables and output GST once approved."
            : "Supplier invoices. Each one adds to payables and input GST once approved. Check ITC on the GST portal in the ITC tracker."}
          {isAdmin ? null : " Your entries wait for admin approval before they reach the books."}
        </p>
      </header>

      <Card title={isSale ? "New sales bill" : "New purchase bill"}>
        {eligibleParties.length === 0 ? (
          <Empty>
            Add a {isSale ? "customer" : "supplier"} first in <a className="text-accent underline" href="/parties">Parties</a>.
          </Empty>
        ) : (
          <ActionForm action={createBillAction} submitLabel={isAdmin ? (isSale ? "Save sales bill" : "Save purchase bill") : "Submit for approval"}>
            <input type="hidden" name="kind" value={kind} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={isSale ? "Customer" : "Supplier"}>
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
              <Field label={isSale ? "Invoice number" : "Supplier invoice number"}>
                <input name="number" required className={inputClass} placeholder="As printed on the bill" />
              </Field>
              <Field label="Invoice date">
                <input name="date" type="date" required defaultValue={today} className={inputClass} />
              </Field>
              <Field label="Due date">
                <input name="dueDate" type="date" required defaultValue={addDays(today, 30)} className={inputClass} />
              </Field>
              <Field label="Taxable value (₹)" hint="Before GST. Indian format is fine, e.g. 1,25,000">
                <input name="taxable" required inputMode="decimal" className={inputClass} placeholder="0.00" />
              </Field>
              <Field label="GST rate">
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
              <input type="checkbox" name="interState" className="h-4 w-4 accent-accent" />
              Inter-state (charge IGST instead of CGST + SGST)
            </label>
          </ActionForm>
        )}
      </Card>

      <Card title={`${isSale ? "Sales" : "Purchases"} (${bills.length})`}>
        {bills.length === 0 ? (
          <Empty>No {isSale ? "sales" : "purchase"} bills yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Number</th>
                  <th className="py-2 pr-3">{isSale ? "Customer" : "Supplier"}</th>
                  <th className="py-2 pr-3">Due</th>
                  <th className="py-2 pr-3 text-right">Taxable</th>
                  <th className="py-2 pr-3 text-right">GST</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 pr-3">Status</th>
                  {isSale ? null : <th className="py-2">ITC</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 pr-3 tabular-nums">{b.date}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{b.number}</td>
                    <td className="py-2 pr-3">{partyName(b.partyId)}</td>
                    <td className="py-2 pr-3 tabular-nums">{b.dueDate}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.taxablePaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.cgstPaise + b.sgstPaise + b.igstPaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.totalPaise)}</td>
                    <td className="py-2 pr-3 text-xs">{b.approval === "approved" ? "Approved" : b.approval === "pending" ? "Pending" : b.approval}</td>
                    {isSale ? null : (
                      <td className="py-2 text-xs">{ITC_STATUS_LABEL[b.itcStatus ?? "unchecked"]}</td>
                    )}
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
