import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR, drCr } from "@/lib/domain/money";
import { accountBalance } from "@/lib/domain/ledgers";
import { saveAccountAction, seedAccountsAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import type { AccountKind, MoneyAccount } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<AccountKind, string> = { savings: "Savings account", cash: "Cash", credit_card: "Credit card" };

/** Balance text: positive is money held (Dr); negative is owed (Cr), as on a credit card. */
const balanceText = (paise: number) => (paise === 0 ? "Nil" : `${formatINR(Math.abs(paise))} ${drCr(paise)}`);

function AccountFields({ account }: { account?: MoneyAccount }) {
  const held = !account || account.openingBalancePaise >= 0;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Name">
        <input name="name" required defaultValue={account?.name ?? ""} className={inputClass} placeholder="e.g. HDFC savings" />
      </Field>
      <Field label="Type">
        <select name="kind" defaultValue={account?.kind ?? "savings"} className={inputClass}>
          <option value="savings">Savings account</option>
          <option value="cash">Cash</option>
          <option value="credit_card">Credit card</option>
        </select>
      </Field>
      <Field label="Opening balance (₹)" hint="The balance on the day the books start. Enter 0 if none.">
        <input
          name="openingAmount"
          inputMode="decimal"
          defaultValue={account ? (Math.abs(account.openingBalancePaise) / 100).toFixed(2) : "0.00"}
          className={inputClass}
        />
      </Field>
      <Field label="Opening side" hint="Dr = money held. Cr = owed, for a credit card.">
        <select name="openingSide" defaultValue={held ? "Dr" : "Cr"} className={inputClass}>
          <option value="Dr">Dr (money held)</option>
          <option value="Cr">Cr (owed)</option>
        </select>
      </Field>
    </div>
  );
}

export default async function AccountsPage() {
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const snapshot = await getStore().snapshot();
  const accounts = snapshot.accounts ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Accounts</h1>
        <p className="text-sm text-muted">
          Where money sits: two savings accounts, cash, and a credit card. Every payment and expense is recorded against one of these, and the bank ledger shows each one separately.
        </p>
      </header>

      {accounts.length === 0 ? (
        <Card title="Set up accounts">
          {isAdmin ? (
            <ActionForm action={seedAccountsAction} submitLabel="Set up the four accounts">
              <p className="text-sm text-muted">Creates Savings account 1, Savings account 2, Cash and Credit card, with zero opening balances. You can rename them and enter opening balances after.</p>
            </ActionForm>
          ) : (
            <Empty>No accounts yet. The admin sets them up here.</Empty>
          )}
        </Card>
      ) : (
        <Card title={`Accounts (${accounts.length})`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3 text-right">Opening</th>
                  <th className="py-2 pr-3 text-right">Current balance</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pr-3 font-medium">{a.name}</td>
                    <td className="py-2 pr-3">{KIND_LABEL[a.kind]}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{balanceText(a.openingBalancePaise)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{balanceText(accountBalance(snapshot, a.id))}</td>
                    <td className="py-2 text-xs">{a.active ? "In use" : "Not in use"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pt-2 text-xs text-muted">For a credit card, Cr means the amount you owe the card company.</p>
        </Card>
      )}

      {isAdmin && accounts.length > 0 ? (
        <>
          <Card title="Edit an account">
            <div className="space-y-6">
              {accounts.map((a) => (
                <details key={a.id} className="rounded-lg border border-subtle p-3">
                  <summary className="cursor-pointer font-medium">{a.name}</summary>
                  <div className="mt-3">
                    <ActionForm action={saveAccountAction} submitLabel="Save account" resetOnSuccess={false}>
                      <input type="hidden" name="id" value={a.id} />
                      <AccountFields account={a} />
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="active" defaultChecked={a.active} className="h-5 w-5 accent-accent md:h-4 md:w-4" />
                        In use (show in payment and expense forms)
                      </label>
                    </ActionForm>
                  </div>
                </details>
              ))}
            </div>
          </Card>
          <Card title="Add an account">
            <ActionForm action={saveAccountAction} submitLabel="Add account">
              <AccountFields />
            </ActionForm>
          </Card>
        </>
      ) : null}
    </div>
  );
}
