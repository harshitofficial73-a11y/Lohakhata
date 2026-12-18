import { describe, expect, it } from "vitest";
import { accountBalance, accountLedger, availableLimit, defaultAccountId } from "./ledgers";
import { buildJournal } from "./reports";
import type { DataSnapshot, Expense, MoneyAccount, Party, Payment } from "./types";

const party: Party = {
  id: "p1",
  name: "Customer",
  type: "customer",
  creditDays: 15,
  openingBalancePaise: 0,
  approval: "approved",
  createdBy: "t",
} as Party;

const accounts: MoneyAccount[] = [
  { id: "s1", name: "Savings 1", kind: "savings", openingBalancePaise: 100000, active: true },
  { id: "s2", name: "Savings 2", kind: "savings", openingBalancePaise: 0, active: true },
  { id: "c", name: "Cash", kind: "cash", openingBalancePaise: 5000, active: true },
  { id: "cc", name: "CC limit", kind: "cc_limit", openingBalancePaise: -20000, active: true, sanctionedLimitPaise: 300000000 },
];

function snap(payments: Payment[] = [], expenses: Expense[] = []): DataSnapshot {
  return { parties: [party], bills: [], payments, expenses, attachments: [], reminders: [], accounts };
}

describe("money accounts", () => {
  it("opening balances post to the books and keep them balanced", () => {
    const lines = buildJournal(snap());
    const dr = lines.reduce((s, l) => s + l.debitPaise, 0);
    const cr = lines.reduce((s, l) => s + l.creditPaise, 0);
    expect(dr).toBe(cr);
    expect(accountBalance(snap(), "s1")).toBe(100000);
    expect(accountBalance(snap(), "cc")).toBe(-20000);
  });

  it("an expense paid from cash reduces only the cash account", () => {
    const expense: Expense = {
      id: "e1", date: "2026-12-10", fy: "2026-27", category: "Rent", payee: "Landlord",
      amountPaise: 3000, mode: "Cash", createdAt: "x", approval: "approved", createdBy: "t", accountId: "c",
    };
    const s = snap([], [expense]);
    expect(accountBalance(s, "c")).toBe(5000 - 3000);
    expect(accountBalance(s, "s1")).toBe(100000);
  });

  it("entries with no account belong to the first savings account", () => {
    const payment: Payment = {
      id: "r1", kind: "receipt", date: "2026-12-10", partyId: "p1", amountPaise: 7000, mode: "NEFT",
      fy: "2026-27", createdAt: "x", approval: "approved", createdBy: "t",
    };
    expect(defaultAccountId(snap())).toBe("s1");
    expect(accountBalance(snap([payment]), "s1")).toBe(107000);
  });

  it("a credit card purchase reduces the card balance and shows in its ledger", () => {
    const expense: Expense = {
      id: "e2", date: "2026-12-18", fy: "2026-27", category: "Freight", payee: "Transporter",
      amountPaise: 4000, mode: "Other", createdAt: "x", approval: "approved", createdBy: "t", accountId: "cc",
    };
    const rows = accountLedger(snap([], [expense]), "cc");
    expect(rows[rows.length - 1].balancePaise).toBe(-24000);
    expect(rows[0].particulars).toBe("Opening balance");
  });

  it("CC limit available = sanctioned limit minus amount drawn", () => {
    expect(availableLimit(snap(), "cc")).toBe(300000000 - 20000);
    expect(availableLimit(snap(), "s1")).toBeNull();
  });
});
