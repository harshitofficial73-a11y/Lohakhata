import Link from "next/link";
import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { createPartyAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const TYPE_LABEL = { customer: "Customer", supplier: "Supplier", both: "Customer & supplier" } as const;

export default async function PartiesPage() {
  const lang = await getLang();
  const t = makeT(lang);
  const store = getStore();
  const snapshot = await store.snapshot();
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const parties = [...snapshot.parties].sort((a, b) => a.name.localeCompare(b.name));
  // Parties waiting for approval are kept out of the snapshot, so they are read separately.
  const waiting = (await store.listUnapprovedParties()).filter((p) => isAdmin || p.createdBy === user?.email);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("party.title")}</h1>
        <p className="text-sm text-muted">
          {t("party.subtitle")}
          {isAdmin ? null : " A party you add waits for admin approval and is usable in bills and payments only after approval."}
        </p>
      </header>

      {waiting.length > 0 ? (
        <Card title={`Waiting for approval (${waiting.length})`}>
          <ul className="divide-y divide-subtle text-sm">
            {waiting.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {p.name} <span className="text-xs text-muted">· {TYPE_LABEL[p.type]} · by {p.createdBy}</span>
                </span>
                <span className="text-xs text-pending">Pending approval</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title={t("party.add")}>
        <ActionForm action={createPartyAction} lang={lang} submitLabel={t("party.save")}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t("party.name")}>
              <input name="name" required className={inputClass} />
            </Field>
            <Field label={t("party.typeLabel")}>
              <select name="type" defaultValue="customer" className={inputClass}>
                <option value="customer">{t("bills.customer")}</option>
                <option value="supplier">{t("bills.supplier")}</option>
                <option value="both">Customer & supplier</option>
              </select>
            </Field>
            <Field label={t("party.whatsapp")} hint={t("party.whatsappHint")}>
              <input name="phone" inputMode="tel" className={inputClass} placeholder="9876543210" />
            </Field>
            <Field label={t("common.gstin") + " (optional)"}>
              <input name="gstin" className={`${inputClass} font-mono uppercase`} maxLength={15} />
            </Field>
            <Field label={t("common.creditDays")}>
              <select name="creditDays" defaultValue="30" className={inputClass}>
                <option value="7">7 days</option>
                <option value="15">15 days</option>
                <option value="30">30 days</option>
              </select>
            </Field>
            <Field label={t("party.openingAmount")} hint={t("party.openingHint")}>
              <input name="openingAmount" required inputMode="decimal" className={inputClass} placeholder="0.00" />
            </Field>
            <Field label={t("party.openingSide")}>
              <select name="openingSide" required defaultValue="Dr" className={inputClass}>
                <option value="Dr">{t("party.sideDr")}</option>
                <option value="Cr">{t("party.sideCr")}</option>
              </select>
            </Field>
            <p className="text-xs text-muted md:col-span-2">
              The opening balance is posted with its Capital entry. Bulk opening balances can still be pasted on the <a className="text-accent underline" href="/opening">{t("nav.opening")}</a> page.
            </p>
          </div>
          <p className="text-xs text-muted">Dr = they owe you (receivable). Cr = you owe them (payable).</p>
        </ActionForm>
      </Card>

      <Card title={`${t("party.all")} (${parties.length})`}>
        {parties.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.type")}</th>
                  <th className="py-2 pr-3">{t("common.phone")}</th>
                  <th className="py-2 pr-3">{t("common.gstin")}</th>
                  <th className="py-2 text-right">{t("party.opening")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {parties.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3">
                      <Link className="font-medium text-accent underline" href={`/parties/${p.id}`}>
                        {p.name}
                      </Link>
                      <div className="text-xs text-muted sm:hidden">{TYPE_LABEL[p.type]}</div>
                    </td>
                    <td className="hidden py-2 pr-3 sm:table-cell">{TYPE_LABEL[p.type]}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{p.phone ?? <span className="text-pending">{t("party.addPhone")}</span>}</td>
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
