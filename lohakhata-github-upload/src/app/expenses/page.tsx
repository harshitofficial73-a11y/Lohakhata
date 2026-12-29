import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { todayIST } from "@/lib/domain/dates";
import { EXPENSE_CATEGORIES, SMALL_EXPENSE_CATEGORY } from "@/lib/domain/types";
import { createExpenseAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { EntryExtras } from "@/components/EntryExtras";
import { ReverseForm } from "@/components/ReverseForm";
import { DeleteButton } from "@/components/DeleteButton";
import { AccountSelect } from "@/components/AccountSelect";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const MODES = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "Other"] as const;
const STATUS_KEY = { approved: "status.approved", pending: "status.pending", rejected: "status.rejected", returned: "status.returned" } as const;

export default async function ExpensesPage() {
  const user = await getCurrentUser();
  const lang = await getLang();
  const t = makeT(lang);
  const snapshot = await getStore().snapshot();
  const rows = [...snapshot.expenses].sort((a, b) => b.date.localeCompare(a.date));
  const isAdmin = user?.role === "admin";

  // Small expenses (petty cash) share this register. Totals count entries that are approved.
  const today = todayIST();
  const smallApproved = rows.filter((e) => e.category === SMALL_EXPENSE_CATEGORY && e.approval === "approved" && !e.reversalOf);
  const smallToday = smallApproved.filter((e) => e.date === today).reduce((s, e) => s + e.amountPaise, 0);
  const smallMonth = smallApproved.filter((e) => e.date.startsWith(today.slice(0, 7))).reduce((s, e) => s + e.amountPaise, 0);
  const cashAccountId = (snapshot.accounts ?? []).find((a) => a.kind === "cash" && a.active)?.id;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("exp.title")}</h1>
        <p className="text-sm text-muted">
          Rent, electricity, salaries, freight and other costs paid from the bank. Each one reduces the bank balance and profit.
          Operator entries need admin approval before they count.
        </p>
      </header>

      <Card title="Small expense (petty cash)">
        <p className="mb-4 text-sm text-muted">
          Tea, auto fare, courier and other small cash spends. Today {formatINR(smallToday)} · this month {formatINR(smallMonth)}.
        </p>
        <ActionForm action={createExpenseAction} lang={lang} submitLabel="Save small expense">
          <input type="hidden" name="category" value={SMALL_EXPENSE_CATEGORY} />
          <input type="hidden" name="mode" value="Cash" />
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="What was it for">
              <input name="payee" required className={inputClass} placeholder="e.g. tea, auto fare, courier" />
            </Field>
            <Field label={`${t("common.amount")} (₹)`}>
              <input name="amount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
            </Field>
            <Field label={t("common.date")}>
              <input name="date" type="date" required defaultValue={today} className={inputClass} />
            </Field>
          </div>
          <AccountSelect accounts={snapshot.accounts ?? []} defaultValue={cashAccountId} />
        </ActionForm>
      </Card>

      <Card title={t("exp.record")}>
        <ActionForm action={createExpenseAction} lang={lang} submitLabel={t("exp.save")}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t("exp.category")}>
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
            <Field label={t("exp.paidTo")}>
              <input name="payee" required className={inputClass} placeholder="Name of the person or business" />
            </Field>
            <Field label={`${t("common.amount")} (₹)`}>
              <input name="amount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
            </Field>
            <Field label={t("common.date")}>
              <input name="date" type="date" required defaultValue={todayIST()} className={inputClass} />
            </Field>
            <Field label={t("exp.paidBy")}>
              <select name="mode" defaultValue="NEFT" className={inputClass}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <AccountSelect accounts={snapshot.accounts ?? []} />
          <EntryExtras lang={lang} descriptionHint="What the expense is for, e.g. electricity bill for November, Plant 1" />
        </ActionForm>
      </Card>

      <Card title={`${t("exp.list")} (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{t("exp.empty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("exp.category")}</th>
                  <th className="py-2 pr-3">{t("exp.paidTo")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.status")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.amount")}</th>
                  {isAdmin ? <th className="py-2 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{e.date}</td>
                    <td className="py-2 pr-3">{e.category}</td>
                    <td className="py-2 pr-3">{e.payee}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{e.note ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">
                      {e.reversalOf ? t("status.reversal") : t(STATUS_KEY[e.approval as keyof typeof STATUS_KEY] ?? "status.pending")}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(e.amountPaise)}</td>
                    {isAdmin ? (
                      <td className="py-2 text-right">
                        <div className="flex flex-col items-end gap-2">
                          {e.approval === "approved" && !e.reversalOf && !snapshot.expenses.some((x) => x.reversalOf === e.id) ? (
                            <>
                              <a className="rounded-md border border-control px-2 py-1 text-xs text-accent" href={`/edit/expense/${e.id}`}>
                                Edit
                              </a>
                              <ReverseForm kind="expense" id={e.id} />
                            </>
                          ) : null}
                          {e.reversalOf || snapshot.expenses.some((x) => x.reversalOf === e.id) ? null : (
                            <DeleteButton kind="expense" id={e.id} />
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
