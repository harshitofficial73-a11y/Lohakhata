import { EVIDENCE_CATEGORIES } from "@/lib/domain/types";
import { Field, inputClass } from "@/components/ui";
import { makeT, type Lang } from "@/lib/i18n";

/**
 * Description and evidence fields that go inside every entry form (bills, receipts, payments, expenses).
 * The file or photo is saved together with the entry, so a bad file stops the entry from being saved.
 */
export function EntryExtras({ lang = "en", descriptionHint }: { lang?: Lang; descriptionHint?: string }) {
  const t = makeT(lang);
  return (
    <div className="space-y-4 rounded-lg border border-subtle p-4">
      <Field label={t("common.descriptionOptional")} hint={descriptionHint ?? t("ev.descriptionHint")}>
        <textarea name="description" rows={2} maxLength={500} className={inputClass} placeholder="e.g. 500 kg MS angles for Shed 2 repair" />
      </Field>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label={t("ev.attachFile")} hint={t("ev.attachHint")}>
          <input name="file" type="file" accept="application/pdf,image/jpeg,image/png,.xlsx" className="block w-full text-sm" />
        </Field>
        <Field label={t("ev.photo")} hint={t("ev.photoHint")}>
          <input name="photo" type="file" accept="image/*" capture="environment" className="block w-full text-sm" />
        </Field>
        <Field label={t("ev.type")}>
          <select name="evidenceCategory" defaultValue="Other" className={inputClass}>
            {EVIDENCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  );
}
