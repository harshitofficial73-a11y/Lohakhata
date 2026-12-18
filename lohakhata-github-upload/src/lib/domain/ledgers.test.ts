import { describe, expect, it } from "vitest";
import { partyLedger, bankLedger, partyBalance } from "./ledgers";
import type { DataSnapshot } from "./types";

const base: DataSnapshot = {
  parties: [
    { id: "c1", name: "Anil Construction", type: "customer", creditDays: 30, openingBalancePaise: 100000 , approval: "approved", createdBy: "test"},
  ],
  bills: [
    {
      id: "b1", kind: "sale", number: "INV-1", date: "2026-12-18", dueDate: "2027-01-17", partyId: "c1", fy: "2026-27",
      taxablePaise: 500000, cgstPaise: 45000, sgstPaise: 45000, igstPaise: 0, totalPaise: 590000,
      description: "MS plates 12 mm", createdAt: "2026-12-18T00:00:00Z", approval: "approved", createdBy: "admin@x",
    },
    {
      id: "b2", kind: "sale", number: "INV-2", date: "2026-12-19", dueDate: "2027-01-18", partyId: "c1", fy: "2026-27",
      taxablePaise: 200000, cgstPaise: 18000, sgstPaise: 18000, igstPaise: 0, totalPaise: 236000,
      createdAt: "2026-12-19T00:00:00Z", approval: "pending", createdBy: "op@x",
    },
  ],
  payments: [
    {
      id: "p1", kind: "receipt", date: "2026-12-20", partyId: "c1", amountPaise: 300000, mode: "NEFT", utr: "UTR1",
      description: "Part payment", fy: "2026-27", createdAt: "2026-12-20T00:00:00Z", approval: "approved", createdBy: "admin@x",
    },
  ],
  expenses: [
    {
      id: "e1", date: "2026-12-21", fy: "2026-27", category: "Electricity", payee: "MSEB", amountPaise: 45000, mode: "Cash",
      note: "November bill", createdAt: "2026-12-21T00:00:00Z", approval: "approved", createdBy: "admin@x",
    },
  ],
  attachments: [],
  reminders: [],
};

describe("party ledger", () => {
  it("shows opening balance, approved bill and receipt with a running balance", () => {
    const rows = partyLedger(base, "c1");
    expect(rows.map((r) => r.particulars)).toEqual(["Opening balance", "Sales INV-1", "Receipt · UTR UTR1"]);
    expect(rows[1].description).toBe("MS plates 12 mm");
    expect(rows[2].description).toBe("Part payment");
    // 1,000 opening Dr + 5,900 sale Dr - 3,000 receipt Cr = 3,900 Dr
    expect(rows[2].balancePaise).toBe(390000);
  });

  it("leaves out pending entries", () => {
    expect(partyLedger(base, "c1").some((r) => r.particulars.includes("INV-2"))).toBe(false);
  });

  it("gives the party balance from approved entries", () => {
    expect(partyBalance(base, "c1")).toBe(390000);
  });
});

describe("bank ledger", () => {
  it("lists money moving through the bank with its mode and running balance", () => {
    const rows = bankLedger(base);
    expect(rows.map((r) => r.particulars)).toEqual(["Receipt · UTR UTR1", "Expense · Electricity · MSEB"]);
    expect(rows[0].debitPaise).toBe(300000);
    expect(rows[1].creditPaise).toBe(45000);
    expect(rows[1].mode).toBe("Cash");
    expect(rows[1].balancePaise).toBe(255000);
  });
});
