import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { importOpeningAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, inputClass } from "@/components/ui";
import { BOOKS_START_DATE } from "@/lib/domain/reports";

export const dynamic = "force-dynamic";

export default async function OpeningPage() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") {
    return (
      <Card title="Opening balances">
        <Empty>Only an admin can set opening balances.</Empty>
      </Card>
    );
  }
  const snapshot = await getStore().snapshot();
  const set = snapshot.parties.filter((p) => p.openingBalancePaise !== 0);
  const drTotal = set.filter((p) => p.openingBalancePaise > 0).reduce((s, p) => s + p.openingBalancePaise, 0);
  const crTotal = set.filter((p) => p.openingBalancePaise < 0).reduce((s, p) => s - p.openingBalancePaise, 0);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Opening balances</h1>
        <p className="text-sm text-muted">
          Books start on {BOOKS_START_DATE}. Enter what each customer owes you (Dr) and what you owe each supplier (Cr).
          Each balance is posted against Capital, so the opening position always balances. Only admins can change these.
        </p>
      </header>

      <Card title="Import from CSV">
        <p className="mb-3 text-sm text-muted">
          One line per party: <code className="font-mono">party name, Dr or Cr, amount</code>. Party names must match Parties exactly.
          A header line <code className="font-mono">party,side,amount</code> is allowed. Nothing is saved if any line has an error.
        </p>
        <ActionForm action={importOpeningAction} submitLabel="Import opening balances">
          <textarea
            name="csv"
            rows={10}
            className={`${inputClass} font-mono`}
            placeholder={"party,side,amount\nRajdhani Builders,Dr,125000\nShri Coke Traders,Cr,80000.50"}
          />
        </ActionForm>
      </Card>

      <Card title="Current opening balances">
        {set.length === 0 ? (
          <Empty>No opening balances set yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Party</th>
                  <th className="py-2 pr-3 text-right">Dr</th>
                  <th className="py-2 pr-3 text-right">Cr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {set.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3">{p.name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-receipt">{p.openingBalancePaise > 0 ? formatINR(p.openingBalancePaise) : ""}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-payment">{p.openingBalancePaise < 0 ? formatINR(-p.openingBalancePaise) : ""}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-2 pr-3">Total (difference goes to Capital)</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatINR(drTotal)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatINR(crTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
