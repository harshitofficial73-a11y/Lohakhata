import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { MemoryStore } from "@/lib/store/memory";
import { supabaseConfigured } from "@/lib/auth/session";
import { buildBill } from "@/lib/domain/ledger";
import { createPartyAction, createBillAction, createPaymentAction, createExpenseAction, importOpeningAction, recordItcAction } from "@/app/actions";

export const dynamic = "force-dynamic";

/**
 * Local preview only: fills the in-memory store with clearly labelled DEMO entries so the screens can be seen.
 * Refused when Supabase is connected, so real books are never touched.
 */
export async function POST(req: NextRequest) {
  if (supabaseConfigured() || !(getStore() instanceof MemoryStore)) {
    return NextResponse.json({ error: "Demo data is only available in local preview" }, { status: 403 });
  }
  delete (globalThis as { __lohakhataMemory?: unknown }).__lohakhataMemory;

  const f = (o: Record<string, string | boolean>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(o)) if (v === true) fd.set(k, "on"); else if (v !== false) fd.set(k, String(v));
    return fd;
  };
  const id = (name: string) => getStore().snapshot().then((s) => s.parties.find((p) => p.name === name)!.id);

  await createPartyAction(null, f({ name: "DEMO Rajdhani Builders", type: "customer", phone: "98765 43210", creditDays: "30" }));
  await createPartyAction(null, f({ name: "DEMO Shri Coke Traders", type: "supplier", gstin: "09ABCDE1234F1Z5", creditDays: "30" }));
  await createPartyAction(null, f({ name: "DEMO Jharkhand Steel Co", type: "customer", phone: "9123456780", creditDays: "45" }));
  await importOpeningAction(null, f({ csv: "party,side,amount\nDEMO Rajdhani Builders,Dr,125000\nDEMO Shri Coke Traders,Cr,80000" }));

  const cust = await id("DEMO Rajdhani Builders");
  const cust2 = await id("DEMO Jharkhand Steel Co");
  const supp = await id("DEMO Shri Coke Traders");

  await createBillAction(null, f({ kind: "sale", number: "DEMO-S-101", date: "2026-11-01", dueDate: "2026-11-30", partyId: cust, taxable: "1,00,000", gstRate: "18" }));
  await createBillAction(null, f({ kind: "sale", number: "DEMO-S-112", date: "2026-12-02", dueDate: "2027-01-01", partyId: cust, taxable: "2,50,000", gstRate: "18" }));
  await createBillAction(null, f({ kind: "sale", number: "DEMO-S-120", date: "2026-12-10", dueDate: "2026-12-25", partyId: cust2, taxable: "4,00,000", gstRate: "18", interState: true }));
  await createBillAction(null, f({ kind: "purchase", number: "DEMO-CT/55", date: "2026-12-01", dueDate: "2026-12-31", partyId: supp, taxable: "50,000", gstRate: "18", interState: true }));
  await createBillAction(null, f({ kind: "purchase", number: "DEMO-CT/61", date: "2026-12-05", dueDate: "2027-01-04", partyId: supp, taxable: "75,000", gstRate: "18", interState: true }));

  await createPaymentAction(null, f({ kind: "receipt", date: "2026-12-05", partyId: cust, amount: "50,000", mode: "NEFT", utr: "DEMO-NEFT-4471" }));
  await createPaymentAction(null, f({ kind: "payment", date: "2026-12-10", partyId: supp, amount: "20,000", mode: "UPI" }));

  await createExpenseAction(null, f({ date: "2026-12-03", category: "Electricity", payee: "DEMO Power Board", amount: "18,400", mode: "NEFT", note: "Demo" }));
  await createExpenseAction(null, f({ date: "2026-12-08", category: "Wages", payee: "DEMO Transport", amount: "6,250", mode: "UPI", note: "Demo" }));

  // The preview user is an admin, so the bills above post straight to the books.
  // Two operator entries are added directly so the Approvals queue has something to show.
  const store = getStore();
  const operator = { actor: "DEMO operator", isAdmin: false };
  await store.addBill({
    ...buildBill(crypto.randomUUID(), { kind: "purchase", number: "DEMO-CT/70", date: "2026-12-12", dueDate: "2027-01-11", partyId: supp, taxablePaise: 3000000, cgstPaise: 0, sgstPaise: 0, igstPaise: 540000 }, new Date().toISOString(), operator),
  });
  await store.addExpense({
    id: crypto.randomUUID(), date: "2026-12-13", category: "Electricity", payee: "DEMO Power Board", amountPaise: 320000, mode: "NEFT", note: "Demo - awaiting approval",
    fy: "2026-27", createdAt: new Date().toISOString(), createdBy: operator.actor, approval: "pending",
  });

  // The first purchase bill is marked as on the GST portal so the ITC tracker shows a result.
  const snap = await store.snapshot();
  const firstPurchase = snap.bills.find((b) => b.kind === "purchase" && b.number === "DEMO-CT/55");
  if (firstPurchase) await recordItcAction(null, f({ billId: firstPurchase.id, status: "available", note: "" }));

  return NextResponse.redirect(new URL("/", req.url), 303);
}
