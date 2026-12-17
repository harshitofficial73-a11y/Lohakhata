import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/domain/money";
import { EVIDENCE_CATEGORIES } from "@/lib/domain/types";
import { uploadEvidenceAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, Field, inputClass } from "@/components/ui";
import { getLang } from "@/lib/i18n/server";
import { makeT } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function EvidencePage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = makeT(lang);
  const snapshot = await getStore().snapshot();
  const store = getStore();

  const targets = [
    ...snapshot.bills.map((b) => ({ value: `bill:${b.id}`, label: `${b.kind === "sale" ? "Sales" : "Purchase"} ${b.number} · ${formatINR(b.totalPaise)}` })),
    ...snapshot.payments.map((p) => ({ value: `payment:${p.id}`, label: `${p.kind === "receipt" ? "Receipt" : "Payment"} ${p.date} · ${formatINR(p.amountPaise)}` })),
    ...snapshot.expenses.map((e) => ({ value: `expense:${e.id}`, label: `Expense ${e.date} · ${e.category} · ${formatINR(e.amountPaise)}` })),
  ];

  const files = await Promise.all(
    snapshot.attachments
      .slice()
      .reverse()
      .map(async (a) => ({ a, url: await store.evidenceUrl(a.storagePath) })),
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("evp.title")}</h1>
        <p className="text-sm text-muted">
          Attach the invoice, payment screenshot or bill to the entry it proves. Use the camera on a phone to photograph paper bills.
          Files are checked by their content (PDF, JPG, PNG or XLSX, up to 15 MB) and are never deleted.
        </p>
      </header>

      <Card title={t("ev.attachFile")}>
        {targets.length === 0 ? (
          <Empty>Record a bill, payment or expense first. Evidence attaches to one of them.</Empty>
        ) : (
          <ActionForm action={uploadEvidenceAction} lang={lang} submitLabel="Upload evidence">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t("evp.attachTo")}>
                <select name="target" required defaultValue={sp.target ?? ""} className={inputClass}>
                  <option value="" disabled>
                    Choose…
                  </option>
                  {targets.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("ev.type")}>
                <select name="category" defaultValue="Other" className={inputClass}>
                  {EVIDENCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("evp.file")}>
                <input name="file" type="file" accept="application/pdf,image/jpeg,image/png,.xlsx" className="block w-full text-sm" />
              </Field>
              <Field label={t("ev.photo")}>
                <input name="photo" type="file" accept="image/*" capture="environment" className="block w-full text-sm" />
              </Field>
            </div>
          </ActionForm>
        )}
      </Card>

      <Card title={`Files (${files.length})`}>
        {files.length === 0 ? (
          <Empty>No evidence attached yet.</Empty>
        ) : (
          <ul className="divide-y divide-subtle text-sm">
            {files.map(({ a, url }) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="font-medium">{a.filename}</div>
                  <div className="text-xs text-muted">
                    {a.category} · {Math.round(a.sizeBytes / 1024)} KB · uploaded by {a.uploadedBy} · SHA-256 {a.sha256.slice(0, 12)}…
                  </div>
                </div>
                <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                  {t("common.open")}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
