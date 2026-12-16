import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { todayIST } from "@/lib/domain/dates";
import { EXPENSE_CATEGORIES } from "@/lib/domain/types";
import { createExpenseAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ReverseForm } from "@/components/ReverseForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";

export const dynamic = "force-dynamic";

const MODES = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "Other"] as const;

export default async function ExpensesPage() {
  const user = await getCurrentUser();
  const snapshot = await getStore().snapshot();
  const rows = [...snapshot.expenses].sort((a, b) => b.date.localeCompare(a.date));
  const isAdmin = user?.role === "admin";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Expenses</h1>
        <p className="text-sm text-muted">
          Rent, electricity, salaries, freight and other costs paid from the bank. Each one reduces the bank balance and profit.
          Operator entries need admin approval before they count.
        </p>
      </header>

      <Card title="Record an expense">
        <ActionForm action={createExpenseAction} submitLabel="Save expense">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Category">
              <select name="category" required defaultValue="" className={inputClass}>
                <option value="" disabled>
                  Choose…
                </option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Paid to">
              <input name="payee" required className={inputClass} placeholder="Name of the person or business" />
            </Field>
            <Field label="Amount (₹)">
              <input name="amount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
            </Field>
            <Field label="Date">
              <input name="date" type="date" required defaultValue={todayIST()} className={inputClass} />
            </Field>
            <Field label="Paid by">
              <select name="mode" defaultValue="NEFT" className={inputClass}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note (optional)">
              <input name="note" className={inputClass} />
            </Field>
          </div>
        </ActionForm>
      </Card>

      <Card title={`Expenses (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>No expenses recorded yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Paid to</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  {isAdmin ? <th className="py-2 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 tabular-nums">{e.date}</td>
                    <td className="py-2 pr-3">{e.category}</td>
                    <td className="py-2 pr-3">{e.payee}</td>
                    <td className="py-2 pr-3 text-xs">
                      {e.reversalOf ? "Reversal" : e.approval === "approved" ? "Approved" : e.approval === "pending" ? "Pending approval" : e.approval}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(e.amountPaise)}</td>
                    {isAdmin ? (
                      <td className="py-2 text-right">
                        {e.approval === "approved" && !e.reversalOf && !snapshot.expenses.some((x) => x.reversalOf === e.id) ? (
                          <ReverseForm kind="expense" id={e.id} />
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
