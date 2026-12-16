import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { createPartyAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";

export const dynamic = "force-dynamic";

const TYPE_LABEL = { customer: "Customer", supplier: "Supplier", both: "Customer & supplier" } as const;

export default async function PartiesPage() {
  const snapshot = await getStore().snapshot();
  const parties = [...snapshot.parties].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Parties</h1>
        <p className="text-sm text-muted">Customers and suppliers. Phone numbers are used for WhatsApp payment reminders.</p>
      </header>

      <Card title="Add a party">
        <ActionForm action={createPartyAction} submitLabel="Save party">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Business name">
              <input name="name" required className={inputClass} />
            </Field>
            <Field label="Type">
              <select name="type" defaultValue="customer" className={inputClass}>
                <option value="customer">Customer</option>
                <option value="supplier">Supplier</option>
                <option value="both">Customer & supplier</option>
              </select>
            </Field>
            <Field label="WhatsApp / mobile" hint="10 digits for India. Used for reminders.">
              <input name="phone" inputMode="tel" className={inputClass} placeholder="9876543210" />
            </Field>
            <Field label="GSTIN (optional)">
              <input name="gstin" className={`${inputClass} font-mono uppercase`} maxLength={15} />
            </Field>
            <Field label="Credit days">
              <input name="creditDays" type="number" min={0} defaultValue={30} className={inputClass} />
            </Field>
            <p className="text-xs text-muted md:col-span-2">
              Opening balances are set on the <a className="text-accent underline" href="/opening">Opening balances</a> page, so each one is posted with its Capital entry.
            </p>
          </div>
          <p className="text-xs text-muted">Dr = they owe you (receivable). Cr = you owe them (payable).</p>
        </ActionForm>
      </Card>

      <Card title={`All parties (${parties.length})`}>
        {parties.length === 0 ? (
          <Empty>No parties yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Phone</th>
                  <th className="py-2 pr-3">GSTIN</th>
                  <th className="py-2 text-right">Opening</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {parties.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3">{p.name}</td>
                    <td className="py-2 pr-3">{TYPE_LABEL[p.type]}</td>
                    <td className="py-2 pr-3 tabular-nums">{p.phone ?? <span className="text-pending">Add phone</span>}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{p.gstin ?? "—"}</td>
                    <td className="py-2 text-right tabular-nums">
                      {p.openingBalancePaise === 0
                        ? "—"
                        : `${formatINR(Math.abs(p.openingBalancePaise))} ${p.openingBalancePaise > 0 ? "Dr" : "Cr"}`}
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
