"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/ui";
import { GST_RATES, DEFAULT_GST_RATE } from "@/config/company";
import { formatINR, parseRupeesToPaise } from "@/lib/domain/money";

/**
 * Taxable value, GST rate and inter-state switch, with the bill total shown as the user types.
 * The total uses the same rounding as the save action, so the preview matches what gets saved.
 */
export function BillAmountFields({
  defaultTaxable = "",
  defaultRate = DEFAULT_GST_RATE,
  defaultInterState = false,
  taxableHint = "Before GST. Indian format is fine, e.g. 1,25,000",
  taxableLabel = "Taxable value (₹)",
  gstLabel = "GST rate",
  interStateLabel = "Inter-state (charge IGST instead of CGST + SGST)",
}: {
  defaultTaxable?: string;
  defaultRate?: number;
  defaultInterState?: boolean;
  taxableHint?: string;
  taxableLabel?: string;
  gstLabel?: string;
  interStateLabel?: string;
}) {
  const [taxable, setTaxable] = useState(defaultTaxable);
  const [rate, setRate] = useState(defaultRate);
  const [interState, setInterState] = useState(defaultInterState);

  let taxablePaise: number | null = null;
  try {
    taxablePaise = taxable.trim() ? parseRupeesToPaise(taxable) : null;
  } catch {
    taxablePaise = null;
  }
  const taxPaise = taxablePaise === null ? null : Math.round((taxablePaise * rate) / 100);
  const halfPaise = taxablePaise === null ? null : Math.round((taxablePaise * rate) / 200);
  // Intra-state tax is two rounded halves, so the total is built the same way the save action builds it.
  const totalPaise =
    taxablePaise === null || taxPaise === null || halfPaise === null
      ? null
      : taxablePaise + (interState ? taxPaise : 2 * halfPaise);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={taxableLabel} hint={taxableHint}>
          <input
            name="taxable"
            required
            inputMode="decimal"
            value={taxable}
            onChange={(e) => setTaxable(e.target.value)}
            className={inputClass}
            placeholder="0.00"
          />
        </Field>
        <Field label={gstLabel}>
          <select name="gstRate" value={String(rate)} onChange={(e) => setRate(Number(e.target.value))} className={inputClass}>
            {GST_RATES.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="interState"
          checked={interState}
          onChange={(e) => setInterState(e.target.checked)}
          className="h-5 w-5 accent-accent md:h-4 md:w-4"
        />
        {interStateLabel}
      </label>
      <div className="rounded-lg border border-subtle bg-hover p-3 text-sm">
        <div className="flex justify-between tabular-nums">
          <span className="text-muted">Taxable value</span>
          <span>{taxablePaise === null ? "—" : formatINR(taxablePaise)}</span>
        </div>
        {interState ? (
          <div className="flex justify-between tabular-nums">
            <span className="text-muted">IGST @ {rate}%</span>
            <span>{taxPaise === null ? "—" : formatINR(taxPaise)}</span>
          </div>
        ) : (
          <>
            <div className="flex justify-between tabular-nums">
              <span className="text-muted">CGST @ {rate / 2}%</span>
              <span>{halfPaise === null ? "—" : formatINR(halfPaise)}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-muted">SGST @ {rate / 2}%</span>
              <span>{halfPaise === null ? "—" : formatINR(halfPaise)}</span>
            </div>
          </>
        )}
        <div className="mt-2 flex justify-between border-t border-subtle pt-2 text-base font-semibold tabular-nums">
          <span>Total value</span>
          <span>{totalPaise === null ? "—" : formatINR(totalPaise)}</span>
        </div>
      </div>
    </>
  );
}
