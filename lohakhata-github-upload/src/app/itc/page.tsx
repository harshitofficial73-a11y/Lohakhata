import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { ITC_STATUSES, ITC_STATUS_LABEL, itcTotals, supplierItcScorecard } from "@/lib/domain/itc";
import { recordItcAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Kpi, inputClass } from "@/components/ui";

export const dynamic = "force-dynamic";

const STATUS_TONE = {
  unchecked: "text-muted",
  available: "text-receipt",
  not_available: "text-payment",
  mismatch: "text-payment",
} as const;

export default async function ItcPage() {
  const snapshot = await getStore().snapshot();
  const purchases = snapshot.bills
    .filter((b) => b.kind === "purchase")
    .sort((a, b) => {
      const rank = (x: typeof a) => ((x.itcStatus ?? "unchecked") === "unchecked" ? 0 : 1);
      return rank(a) - rank(b) || b.date.localeCompare(a.date);
    });
  const totals = itcTotals(purchases);
  const scores = supplierItcScorecard(purchases, snapshot.parties);
  const partyFor = (id: string) => snapshot.parties.find((p) => p.id === id);
  const unchecked = purchases.filter((b) => (b.itcStatus ?? "unchecked") === "unchecked").length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">ITC tracker</h1>
        <p className="text-sm text-muted">
          Check each purchase bill on the GST portal (Returns, then GSTR-2B for the month, or the invoice view for the
          supplier's GSTIN). Record what you found. The app keeps the record for each supplier, so you can see who is
          uploading their bills.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Available" value={formatINR(totals.available)} tone="in" hint="Credit can be claimed" />
        <Kpi label="Not checked" value={`${unchecked} bills`} tone="pending" hint={formatINR(totals.unchecked)} />
        <Kpi label="Not available" value={formatINR(totals.notAvailable)} tone="out" hint="Supplier has not uploaded" />
        <Kpi label="Mismatch" value={formatINR(totals.mismatch)} tone="out" hint="Details differ on portal" />
      </section>

      <Card title="Supplier upload record">
        {scores.length === 0 ? (
          <Empty>No purchase bills yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Supplier</th>
                  <th className="py-2 pr-3 text-right">Bills</th>
                  <th className="py-2 pr-3 text-right">On portal</th>
                  <th className="py-2 pr-3 text-right">Not on portal</th>
                  <th className="py-2 pr-3 text-right">Mismatch</th>
                  <th className="py-2 text-right">Upload rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {scores.map((s) => (
                  <tr key={s.partyId}>
                    <td className="py-2 pr-3">{s.partyName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.invoices}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-receipt">{s.available}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-payment">{s.notAvailable}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-payment">{s.mismatch}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">{s.uploadRatePct === null ? "—" : `${s.uploadRatePct}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Purchase bills to check (${purchases.length})`}>
        {purchases.length === 0 ? (
          <Empty>No purchase bills yet. Add them under Purchase bills.</Empty>
        ) : (
          <ul className="divide-y divide-subtle">
            {purchases.map((b) => {
              const status = b.itcStatus ?? "unchecked";
              const party = partyFor(b.partyId);
              const tax = b.cgstPaise + b.sgstPaise + b.igstPaise;
              return (
                <li key={b.id} className="py-4">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="font-medium">
                        {party?.name ?? "Unknown supplier"} · <span className="font-mono text-sm">{b.number}</span>
                      </div>
                      <div className="text-xs text-muted">
                        {b.date} · GSTIN {party?.gstin ?? "not recorded"} · taxable {formatINR(b.taxablePaise)} · GST{" "}
                        {formatINR(tax)}
                      </div>
                    </div>
                    <span className={`text-sm font-medium ${STATUS_TONE[status]}`}>
                      {ITC_STATUS_LABEL[status]}
                      {b.itcCheckedOn ? <span className="ml-1 text-xs text-muted">checked {b.itcCheckedOn}</span> : null}
                    </span>
                  </div>
                  {b.itcNote ? <p className="mb-2 text-xs text-muted">Note: {b.itcNote}</p> : null}
                  <ActionForm action={recordItcAction} submitLabel="Save result">
                    <input type="hidden" name="billId" value={b.id} />
                    <div className="grid gap-3 md:grid-cols-[12rem_1fr]">
                      <label className="text-sm">
                        <span className="mb-1 block text-muted">Result on portal</span>
                        <select name="status" defaultValue={status} className={inputClass}>
                          {ITC_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {ITC_STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm">
                        <span className="mb-1 block text-muted">Note (required for Not available or Mismatch)</span>
                        <input name="note" defaultValue={b.itcNote ?? ""} className={inputClass} placeholder="e.g. Invoice absent in GSTR-2B for Nov" />
                      </label>
                    </div>
                  </ActionForm>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
