"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/ui";
import { DEEMED_GST_RATE } from "@/config/company";
import { formatINR, parseRupeesToPaise } from "@/lib/domain/money";

/**
 * One box for the total amount, GST included. GST is deemed at the fixed rate, so the taxable value and tax
 * are worked out from the total. The preview uses the same split as the save action.
 */
export function BillAmountFields({
  defaultTotal = "",
  defaultInterState = false,
  interStateLabel = "Inter-state (charge IGST instead of CGST + SGST)",
}: {
  defaultTotal?: string;
  defaultInterState?: boolean;
  interStateLabel?: string;
}) {
  const [total, setTotal] = useState(defaultTotal);
  const [interState, setInterState] = useState(defaultInterState);
  const rate = DEEMED_GST_RATE;

  let totalPaise: number | null = null;
  try {
    totalPaise = total.trim() ? parseRupeesToPaise(total) : null;
  } catch {
    totalPaise = null;
  }
  const taxablePaise = totalPaise === null ? null : Math.round((totalPaise * 100) / (100 + rate));
  const taxPaise = totalPaise === null || taxablePaise === null ? null : totalPaise - taxablePaise;
  const cgstPaise = taxPaise === null ? null : Math.floor(taxPaise / 2);

  return (
    <>
      <Field label={`Total amount incl. ${rate}% GST (₹)`} hint="Enter the amount including GST. Indian format is fine, e.g. 1,25,000">
        <input
          name="total"
          required
          inputMode="decimal"
          value={total}
          onChange={(e) => setTotal(e.target.value)}
          className={inputClass}
          placeholder="0.00"
        />
      </Field>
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
              <span>{cgstPaise === null ? "—" : formatINR(cgstPaise)}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-muted">SGST @ {rate / 2}%</span>
              <span>{taxPaise === null || cgstPaise === null ? "—" : formatINR(taxPaise - cgstPaise)}</span>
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
