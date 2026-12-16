import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { todayIST } from "@/lib/domain/dates";
import { createPaymentAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { ReverseForm } from "@/components/ReverseForm";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";

export const dynamic = "force-dynamic";

const MODES = ["UPI", "NEFT", "RTGS", "IMPS", "Cheque", "Cash", "Other"] as const;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const sp = await searchParams;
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
        <h1 className="text-2xl font-semibold">{isReceipt ? "Receipts" : "Payments"}</h1>
        <p className="text-sm text-muted">
          {isReceipt
            ? "Money received from customers. Reduces receivables and increases the bank balance."
            : "Money paid to suppliers. Reduces payables and reduces the bank balance."}
        </p>
      </header>

      <Card title={isReceipt ? "Record a receipt" : "Record a payment"}>
        {eligible.length === 0 ? (
          <Empty>
            Add a {isReceipt ? "customer" : "supplier"} first in <a className="text-accent underline" href="/parties">Parties</a>.
          </Empty>
        ) : (
          <ActionForm action={createPaymentAction} submitLabel={isReceipt ? "Save receipt" : "Save payment"}>
            <input type="hidden" name="kind" value={kind} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={isReceipt ? "Customer" : "Supplier"}>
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
              <Field label="Amount (₹)">
                <input name="amount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
              </Field>
              <Field label="Date">
                <input name="date" type="date" required defaultValue={today} className={inputClass} />
              </Field>
              <Field label="Mode">
                <select name="mode" defaultValue="UPI" className={inputClass}>
                  {MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="UTR / reference" hint="Bank reference. A repeated UTR is rejected.">
                <input name="utr" className={`${inputClass} font-mono`} placeholder="e.g. 412345678901" />
              </Field>
            </div>
          </ActionForm>
        )}
      </Card>

      <Card title={`${isReceipt ? "Receipts" : "Payments"} (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>Nothing recorded yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">{isReceipt ? "Customer" : "Supplier"}</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">UTR</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  {isAdmin ? <th className="py-2 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 tabular-nums">{p.date}</td>
                    <td className="py-2 pr-3">{partyName(p.partyId)}</td>
                    <td className="py-2 pr-3">{p.mode}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{p.utr ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">
                      {p.reversalOf ? "Reversal" : p.approval === "approved" ? "Approved" : p.approval === "pending" ? "Pending" : p.approval}
                    </td>
                    <td className={`py-2 pr-3 text-right tabular-nums ${isReceipt ? "text-receipt" : "text-payment"}`}>
                      {formatINR(p.amountPaise)} {isReceipt ? "Cr" : "Dr"}
                    </td>
                    {isAdmin ? (
                      <td className="py-2 text-right">
                        {p.approval === "approved" && !p.reversalOf && !snapshot.payments.some((x) => x.reversalOf === p.id) ? (
                          <ReverseForm kind="payment" id={p.id} />
                        ) : null}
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
