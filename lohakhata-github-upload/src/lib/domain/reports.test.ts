import { describe, expect, it } from "vitest";
import { parseOpeningCsv } from "./opening";
import { profitAndLoss, balanceSheet, booked } from "./reports";
import { buildBill } from "./ledger";
import type { DataSnapshot, Expense, Party } from "./types";

const NOW = "2026-12-16T04:00:00.000Z";
const customer: Party = { id: "c1", name: "Rajdhani Builders", type: "customer", phone: "9876543210", creditDays: 30, openingBalancePaise: 0, approval: "approved", createdBy: "test", createdAt: NOW } as Party;
const supplier: Party = { id: "s1", name: "Shri Coke Traders", type: "supplier", phone: "", creditDays: 30, openingBalancePaise: 0, approval: "approved", createdBy: "test", createdAt: NOW } as Party;

function expense(id: string, amount: number, approval: "approved" | "pending", reversalOf?: string): Expense {
  return {
    id, date: "2026-12-03", category: "Electricity", payee: "Power Board", amountPaise: amount, mode: "NEFT",
    note: "", fy: "2026-27", createdAt: NOW, createdBy: "op", approval, reversalOf,
  } as Expense;
}

describe("opening balance CSV import", () => {
  const parties = [customer, supplier];

  it("accepts Dr and Cr lines and skips a header", () => {
    const r = parseOpeningCsv("party,side,amount\nRajdhani Builders,Dr,125000\nShri Coke Traders,Cr,80000.50", parties);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.totalDrPaise).toBe(12500000);
    expect(r.totalCrPaise).toBe(8000050);
  });

  it("reports unknown parties and bad sides without importing anything", () => {
    const r = parseOpeningCsv("Unknown Co,Dr,100\nRajdhani Builders,Xx,100", parties);
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe("profit and loss with expenses", () => {
  it("subtracts approved expenses and ignores pending ones", () => {
    const snapshot: DataSnapshot = {
      parties: [customer, supplier],
      bills: [buildBill("b1", { kind: "sale", number: "S1", date: "2026-12-10", dueDate: "2027-01-09", partyId: customer.id, taxablePaise: 10000000, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 }, NOW)],
      payments: [],
      reminders: [],
      expenses: [expense("e1", 1840000, "approved"), expense("e2", 625000, "pending")],
      attachments: [],
    } as DataSnapshot;
    const pl = profitAndLoss(snapshot, "2026-27");
    expect(pl.salesPaise).toBe(10000000);
    expect(pl.expensesPaise).toBe(1840000);
    expect(pl.netProfitPaise).toBe(10000000 - 1840000);
  });

  it("a reversed expense drops out of the books", () => {
    const snapshot: DataSnapshot = {
      parties: [], bills: [], payments: [], reminders: [], attachments: [],
      expenses: [expense("e1", 500000, "approved"), expense("e1r", 500000, "approved", "e1")],
    } as DataSnapshot;
    expect(profitAndLoss(snapshot, "2026-27").expensesPaise).toBe(0);
  });
});

describe("approval gating", () => {
  it("booked() keeps only approved entries", () => {
    const snapshot = {
      parties: [customer], payments: [], reminders: [], attachments: [],
      bills: [
        { ...buildBill("ok", { kind: "sale", number: "A", date: "2026-12-10", dueDate: "2027-01-09", partyId: customer.id, taxablePaise: 100, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 }, NOW, { actor: "op", isAdmin: false }), approval: "pending" },
      ],
      expenses: [expense("x", 100, "pending")],
    } as DataSnapshot;
    expect(booked(snapshot).expenses).toHaveLength(0);
    expect(booked(snapshot).bills).toHaveLength(0);
  });

  it("balance sheet reports total assets", () => {
    const bs = balanceSheet({ parties: [], bills: [], payments: [], reminders: [], expenses: [], attachments: [] } as DataSnapshot);
    expect(bs.totalAssetsPaise).toBe(0);
  });
});
