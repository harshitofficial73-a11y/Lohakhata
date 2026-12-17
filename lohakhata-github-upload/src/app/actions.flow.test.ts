import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { createPartyAction, createBillAction, createPaymentAction, recordItcAction, logReminderAction, importOpeningAction } from "./actions";
import { getStore } from "@/lib/store";
import { buildDashboard } from "@/lib/domain/reports";

function form(fields: Record<string, string | boolean>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === true) fd.set(k, "on");
    else if (v !== false) fd.set(k, v);
  }
  return fd;
}

beforeEach(() => {
  delete (globalThis as { __lohakhataMemory?: unknown }).__lohakhataMemory;
});

describe("server action flow", () => {
  it("records parties, bills, receipts, payments, ITC checks and reminders end to end", async () => {
    const store = getStore();
    expect(store.kind).toBe("memory");

    const cust = await createPartyAction(null, form({ name: "Rajdhani Builders", type: "customer", phone: "98765 43210", creditDays: "30", openingAmount: "0", openingSide: "Dr" }));
    expect(cust.ok).toBe(true);
    const supp = await createPartyAction(null, form({ name: "Shri Coke Traders", type: "supplier", gstin: "09ABCDE1234F1Z5", creditDays: "30", openingAmount: "0", openingSide: "Cr" }));
    const opening = await importOpeningAction(null, form({ csv: "party,side,amount\nShri Coke Traders,Cr,1000" }));
    expect(opening.ok).toBe(true);
    expect(supp.ok).toBe(true);

    let snap = await store.snapshot();
    const customer = snap.parties.find((p) => p.name === "Rajdhani Builders")!;
    const supplier = snap.parties.find((p) => p.name === "Shri Coke Traders")!;
    expect(supplier.openingBalancePaise).toBe(-100000);

    // Sales bill, 18% intra-state: 1,00,000 taxable -> CGST 9,000 + SGST 9,000
    const sale = await createBillAction(null, form({ kind: "sale", number: "INV-001", date: "2026-11-01", dueDate: "2026-11-30", partyId: customer.id, taxable: "1,00,000", gstRate: "18" }));
    expect(sale.ok).toBe(true);

    // Duplicate invoice number is blocked
    const dup = await createBillAction(null, form({ kind: "sale", number: "inv-001", date: "2026-11-02", dueDate: "2026-12-01", partyId: customer.id, taxable: "5,000", gstRate: "18" }));
    expect(dup.ok).toBe(false);
    expect(dup.errors?.[0]).toMatch(/already recorded/);

    // Purchase bill, inter-state 18%
    const purchase = await createBillAction(null, form({ kind: "purchase", number: "CT/55", date: "2026-12-01", dueDate: "2026-12-31", partyId: supplier.id, taxable: "50,000", gstRate: "18", interState: true }));
    expect(purchase.ok).toBe(true);

    // Wrong party type is rejected
    const wrong = await createBillAction(null, form({ kind: "sale", number: "X1", date: "2026-11-02", dueDate: "2026-12-01", partyId: supplier.id, taxable: "100", gstRate: "18" }));
    expect(wrong.ok).toBe(false);

    // Receipt of 50,000 with UTR; repeated UTR is blocked
    const rec = await createPaymentAction(null, form({ kind: "receipt", date: "2026-12-05", partyId: customer.id, amount: "50,000", mode: "NEFT", utr: "NEFT4471" }));
    expect(rec.ok).toBe(true);
    const repeat = await createPaymentAction(null, form({ kind: "receipt", date: "2026-12-06", partyId: customer.id, amount: "1,000", mode: "NEFT", utr: "neft4471" }));
    expect(repeat.ok).toBe(false);

    // Supplier payment
    const pay = await createPaymentAction(null, form({ kind: "payment", date: "2026-12-10", partyId: supplier.id, amount: "20,000", mode: "UPI" }));
    expect(pay.ok).toBe(true);

    // ITC: not available requires a note
    snap = await store.snapshot();
    const pb = snap.bills.find((b) => b.kind === "purchase")!;
    const noNote = await recordItcAction(null, form({ billId: pb.id, status: "not_available", note: "" }));
    expect(noNote.ok).toBe(false);
    const ok = await recordItcAction(null, form({ billId: pb.id, status: "available", note: "" }));
    expect(ok.ok).toBe(true);

    // Reminder logged
    const rem = await logReminderAction(customer.id, 4000000);
    expect(rem.ok).toBe(true);

    // Dashboard reflects posted entries
    snap = await store.snapshot();
    const d = buildDashboard(snap, "2026-12-16", "2026-27");
    // Amounts are paise: ₹1,00,000 = 10,000,000 paise.
    expect(d.salesPaise).toBe(10_000_000);
    expect(d.purchasesPaise).toBe(5_000_000);
    // Sale total 1,00,000 + 18% = 1,18,000 -> 11,800,000; less receipt 5,000,000.
    expect(d.receivablesPaise).toBe(11_800_000 - 5_000_000);
    // Opening 100,000 + purchase total 5,90,000 - payment 2,00,000.
    expect(d.payablesPaise).toBe(100_000 + 5_900_000 - 2_000_000);
    expect(d.bankPaise).toBe(5_000_000 - 2_000_000);
    // IGST on the purchase is 18% of 50,000 = 9,000 rupees = 900,000 paise, marked available.
    expect(d.itc.available).toBe(900_000);
    expect(snap.reminders).toHaveLength(1);
  });
});
