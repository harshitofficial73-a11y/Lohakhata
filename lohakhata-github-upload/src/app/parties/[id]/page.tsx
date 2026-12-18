import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { formatINR, drCr } from "@/lib/domain/money";
import { partyBalance, partyLedger } from "@/lib/domain/ledgers";
import { Card, Empty, Field, Kpi, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/session";
import { updatePartyAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DeleteButton } from "@/components/DeleteButton";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const TYPE_LABEL = { customer: "Customer", supplier: "Supplier", both: "Customer & supplier" } as const;

export default async function PartyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lang = await getLang();
  const t = makeT(lang);
  const store = getStore();
  const snapshot = await store.snapshot();
  const party = snapshot.parties.find((p) => p.id === id);
  if (!party) notFound();
  const isAdmin = (await getCurrentUser())?.role === "admin";

  const balanceText = (paise: number) => (paise === 0 ? t("common.settled") : `${formatINR(Math.abs(paise))} ${drCr(paise)}`);
  const ledger = partyLedger(snapshot, id);
  const balance = partyBalance(snapshot, id);
  const bills = snapshot.bills.filter((b) => b.partyId === id).sort((a, b) => b.date.localeCompare(a.date));
  const payments = snapshot.payments.filter((p) => p.partyId === id).sort((a, b) => b.date.localeCompare(a.date));
  const entryLabel = new Map<string, string>([
    ...bills.map((b) => [b.id, `${b.kind === "sale" ? "Sales" : "Purchase"} ${b.number}`] as const),
    ...payments.map((p) => [p.id, `${p.kind === "receipt" ? "Receipt" : "Payment"} ${p.date}`] as const),
  ]);
  const files = await Promise.all(
    snapshot.attachments
      .filter((a) => entryLabel.has(a.targetId))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .map(async (a) => ({ a, url: await store.evidenceUrl(a.storagePath) })),
  );
  const waiting = (n: number) => `${n} ${t("common.waitingApproval")}`;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <Link href="/parties" className="inline-block py-1 text-sm text-accent underline">
          {t("party.backToList")}
        </Link>
        <h1 className="text-2xl font-semibold">{party.name}</h1>
        <p className="text-sm text-muted">
          {TYPE_LABEL[party.type]} · {party.phone ? `+${party.phone}` : t("common.noPhone")} · {t("common.gstin")} {party.gstin ?? t("common.notGiven")} · {t("common.creditDays")} {party.creditDays}
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Kpi
          label={t("common.balance")}
          value={balanceText(balance)}
          hint={balance > 0 ? t("common.theyOweYou") : balance < 0 ? t("common.youOweThem") : t("common.nothingOutstanding")}
          tone={balance > 0 ? "in" : balance < 0 ? "out" : "neutral"}
        />
        <Kpi label={t("bills.list")} value={bills.length} hint={waiting(bills.filter((b) => b.approval === "pending").length)} />
        <Kpi label={t("pay.receiptsTitle") + " / " + t("pay.paymentsTitle")} value={payments.length} hint={waiting(payments.filter((p) => p.approval === "pending").length)} />
      </div>

      <Card title={`${t("party.ledger")} (${ledger.length})`}>
        {ledger.length === 0 ? (
          <Empty>{t("party.ledgerEmpty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("common.particulars")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.debit")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.credit")}</th>
                  <th className="py-2 text-right">{t("common.balance")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {ledger.map((r, i) => (
                  <tr key={`${r.voucherId}-${i}`}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{r.date}</td>
                    <td className="py-2 pr-3">{r.particulars === "Opening balance" ? t("common.openingBalance") : r.particulars}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{r.description ?? "—"}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.debitPaise ? formatINR(r.debitPaise) : ""}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.creditPaise ? formatINR(r.creditPaise) : ""}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">{balanceText(r.balancePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`${t("party.billsTitle")} (${bills.length})`}>
        {bills.length === 0 ? (
          <Empty>{t("party.billsEmpty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("common.number")}</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.due")}</th>
                  <th className="py-2 pr-3 text-right">{t("common.total")}</th>
                  <th className="py-2">{t("common.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{b.date}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{b.number}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{b.description ?? "—"}</td>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{b.dueDate}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(b.totalPaise)}</td>
                    <td className="py-2 text-xs">{b.approval === "approved" ? t("status.approved") : b.approval === "pending" ? t("status.pending") : b.approval}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`${t("party.paymentsTitle")} (${payments.length})`}>
        {payments.length === 0 ? (
          <Empty>{t("party.paymentsEmpty")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t("common.date")}</th>
                  <th className="py-2 pr-3">{t("common.type")}</th>
                  <th className="py-2 pr-3">{t("common.mode")}</th>
                  <th className="py-2 pr-3">UTR</th>
                  <th className="py-2 pr-3">{t("common.description")}</th>
                  <th className="py-2 pr-3">{t("common.status")}</th>
                  <th className="py-2 text-right">{t("common.amount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{p.date}</td>
                    <td className="py-2 pr-3">{p.kind === "receipt" ? t("nav.receipts") : t("nav.payments")}</td>
                    <td className="py-2 pr-3">{p.mode}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{p.utr ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs text-muted">{p.description ?? "—"}</td>
                    <td className="py-2 pr-3 text-xs">{p.reversalOf ? t("status.reversal") : p.approval === "approved" ? t("status.approved") : p.approval === "pending" ? t("status.pending") : p.approval}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">{formatINR(p.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`${t("party.evidenceTitle")} (${files.length})`}>
        {files.length === 0 ? (
          <Empty>{t("party.evidenceEmpty")}</Empty>
        ) : (
          <ul className="divide-y divide-subtle text-sm">
            {files.map(({ a, url }) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{a.filename}</div>
                  <div className="text-xs text-muted">
                    {entryLabel.get(a.targetId)} · {a.category} · {Math.round(a.sizeBytes / 1024)} KB · {a.uploadedAt.slice(0, 10)}
                  </div>
                </div>
                <a href={url} target="_blank" rel="noopener noreferrer" className="py-2 text-accent underline">
                  {t("common.open")}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isAdmin ? (
        <Card title="Admin: edit party" action={<DeleteButton kind="party" id={party.id} label="Delete party" />}>
          <ActionForm action={updatePartyAction} submitLabel="Save party" resetOnSuccess={false}>
            <input type="hidden" name="id" value={party.id} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t("party.name")}>
                <input name="name" required defaultValue={party.name} className={inputClass} />
              </Field>
              <Field label={t("party.typeLabel")}>
                <select name="type" defaultValue={party.type} className={inputClass}>
                  <option value="customer">{t("bills.customer")}</option>
                  <option value="supplier">{t("bills.supplier")}</option>
                  <option value="both">Customer & supplier</option>
                </select>
              </Field>
              <Field label={t("party.whatsapp")}>
                <input name="phone" inputMode="tel" defaultValue={party.phone ?? ""} className={inputClass} />
              </Field>
              <Field label={t("common.gstin") + " (optional)"}>
                <input name="gstin" defaultValue={party.gstin ?? ""} maxLength={15} className={`${inputClass} font-mono uppercase`} />
              </Field>
              <Field label={t("common.creditDays")}>
                <select name="creditDays" defaultValue={String(party.creditDays)} className={inputClass}>
                  <option value="7">7 days</option>
                  <option value="15">15 days</option>
                  <option value="30">30 days</option>
                </select>
              </Field>
              <Field label={t("party.openingAmount")} hint={t("party.openingHint")}>
                <input
                  name="openingAmount"
                  required
                  inputMode="decimal"
                  defaultValue={(Math.abs(party.openingBalancePaise) / 100).toFixed(2)}
                  className={inputClass}
                />
              </Field>
              <Field label={t("party.openingSide")}>
                <select name="openingSide" defaultValue={party.openingBalancePaise < 0 ? "Cr" : "Dr"} className={inputClass}>
                  <option value="Dr">{t("party.sideDr")}</option>
                  <option value="Cr">{t("party.sideCr")}</option>
                </select>
              </Field>
            </div>
            <p className="text-xs text-muted">Changing the party type is refused while it has bills or payments of the other kind.</p>
          </ActionForm>
        </Card>
      ) : null}
    </div>
  );
}
