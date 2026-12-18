import type { MoneyAccount } from "@/lib/domain/types";
import { Field, inputClass } from "@/components/ui";

const KIND_LABEL = { savings: "Savings", cash: "Cash", credit_card: "Credit card" } as const;

/**
 * Picks the money account a payment or expense moved through. Defaults to the first savings account,
 * or to the entry's own account when editing. Shows nothing until accounts are set up.
 */
export function AccountSelect({ accounts, defaultValue }: { accounts: MoneyAccount[]; defaultValue?: string }) {
  const active = accounts.filter((a) => a.active);
  if (active.length === 0) return null;
  const fallback = active.find((a) => a.kind === "savings")?.id ?? active[0].id;
  return (
    <Field label="Account" hint="The savings account, cash or credit card it went through">
      <select name="accountId" defaultValue={defaultValue ?? fallback} className={inputClass}>
        {active.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} ({KIND_LABEL[a.kind]})
          </option>
        ))}
      </select>
    </Field>
  );
}
