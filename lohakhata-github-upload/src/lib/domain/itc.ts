import type { Paise } from "./money";
import type { Bill, ItcStatus, Party } from "./types";

export const ITC_STATUS_LABEL: Record<ItcStatus, string> = {
  unchecked: "Not checked",
  available: "Available",
  not_available: "Not available",
  mismatch: "Mismatch",
};

export const ITC_STATUSES: ItcStatus[] = ["unchecked", "available", "not_available", "mismatch"];

export interface ItcTotals {
  unchecked: Paise;
  available: Paise;
  notAvailable: Paise;
  mismatch: Paise;
}

const taxOf = (b: Bill): Paise => b.cgstPaise + b.sgstPaise + b.igstPaise;

/** GST on purchase bills grouped by ITC status. */
export function itcTotals(bills: Bill[]): ItcTotals {
  const t: ItcTotals = { unchecked: 0, available: 0, notAvailable: 0, mismatch: 0 };
  for (const b of bills) {
    if (b.kind !== "purchase") continue;
    const tax = taxOf(b);
    switch (b.itcStatus ?? "unchecked") {
      case "unchecked":
        t.unchecked += tax;
        break;
      case "available":
        t.available += tax;
        break;
      case "not_available":
        t.notAvailable += tax;
        break;
      case "mismatch":
        t.mismatch += tax;
        break;
    }
  }
  return t;
}

export interface SupplierItcScore {
  partyId: string;
  partyName: string;
  invoices: number;
  available: number;
  notAvailable: number;
  mismatch: number;
  unchecked: number;
  /** Share of checked invoices that the supplier has uploaded correctly. Null until something is checked. */
  uploadRatePct: number | null;
}

/** Per-supplier record of whether their bills reached the GST portal. */
export function supplierItcScorecard(bills: Bill[], parties: Party[]): SupplierItcScore[] {
  const byId = new Map<string, SupplierItcScore>();
  for (const b of bills) {
    if (b.kind !== "purchase") continue;
    const party = parties.find((p) => p.id === b.partyId);
    if (!party) continue;
    const row =
      byId.get(b.partyId) ??
      { partyId: b.partyId, partyName: party.name, invoices: 0, available: 0, notAvailable: 0, mismatch: 0, unchecked: 0, uploadRatePct: null };
    row.invoices += 1;
    const status = b.itcStatus ?? "unchecked";
    if (status === "available") row.available += 1;
    else if (status === "not_available") row.notAvailable += 1;
    else if (status === "mismatch") row.mismatch += 1;
    else row.unchecked += 1;
    byId.set(b.partyId, row);
  }
  for (const row of byId.values()) {
    const checked = row.available + row.notAvailable + row.mismatch;
    row.uploadRatePct = checked === 0 ? null : Math.round((row.available / checked) * 100);
  }
  return [...byId.values()].sort((a, b) => (a.uploadRatePct ?? 101) - (b.uploadRatePct ?? 101));
}

export class ItcError extends Error {}

/** Records the result of a manual GST portal check on one purchase bill. */
export function recordItcCheck(
  bill: Bill,
  status: ItcStatus,
  checkedOn: string,
  note?: string,
): Bill {
  if (bill.kind !== "purchase") throw new ItcError("ITC checks apply only to purchase bills");
  const trimmed = note?.trim();
  if ((status === "not_available" || status === "mismatch") && !trimmed) {
    throw new ItcError("A note is required when ITC is not available or mismatched (say what you saw on the portal)");
  }
  return { ...bill, itcStatus: status, itcCheckedOn: checkedOn, itcNote: trimmed || undefined };
}
