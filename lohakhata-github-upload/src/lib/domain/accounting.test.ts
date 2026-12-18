import { describe, expect, it } from "vitest";
import { parseRupeesToPaise, formatINR, drCr } from "./money";
import { financialYearOf, addDays, daysBetween } from "./dates";
import { buildBill, postPayment, postReceipt, postSaleBill, postPurchaseBill, assertBalanced, LedgerError, postOpeningBalance } from "./ledger";
import { buildJournal, buildDashboard, openItemsByParty, ageingBuckets, toOutstandingSummary } from "./reports";
import { buildReminders, reminderMessage, whatsappLink, REMINDER_INTERVAL_DAYS } from "./reminders";
import { checkBillDuplicate, checkPaymentDuplicate } from "./duplicates";
import { recordItcCheck, supplierItcScorecard, itcTotals } from "./itc";
import type { DataSnapshot, Party, Payment } from "./types";

const NOW = "2026-12-16T12:55:00.000Z";

const customer: Party = { id: "c1", name: "Rajdhani Builders", type: "customer", phone: "9876543210", creditDays: 30, openingBalancePaise: 0 , approval: "approved", createdBy: "test"};
const supplier: Party = { id: "s1", name: "Shri Coke Traders", type: "supplier", gstin: "09ABCDE1234F1Z5", creditDays: 30, openingBalancePaise: 0 , approval: "approved", createdBy: "test"};

function sale(id: string, number: string, date: string, dueDate: string, taxable: number, cgst = 0, igst = 0) {
  return buildBill(id, { kind: "sale", number, date, dueDate, partyId: customer.id, taxablePaise: taxable, cgstPaise: cgst, sgstPaise: cgst, igstPaise: igst }, NOW);
}
function purchase(id: string, number: string, date: string, taxable: number, cgst = 0, igst = 0) {
  return buildBill(id, { kind: "purchase", number, date, dueDate: addDays(date, 30), partyId: supplier.id, taxablePaise: taxable, cgstPaise: cgst, sgstPaise: cgst, igstPaise: igst }, NOW);
}
function receipt(id: string, date: string, amount: number, utr?: string): Payment {
  return { id, kind: "receipt", date, partyId: customer.id, amountPaise: amount, mode: "NEFT", utr, fy: financialYearOf(date), createdAt: NOW, approval: "approved", createdBy: "test" };
}
function payment(id: string, date: string, amount: number, utr?: string): Payment {
  return { id, kind: "payment", date, partyId: supplier.id, amountPaise: amount, mode: "UPI", utr, fy: financialYearOf(date), createdAt: NOW, approval: "approved", createdBy: "test" };
}

describe("money", () => {
  it("parses Indian-grouped rupees into paise exactly", () => {
    expect(parseRupeesToPaise("1,25,000.50")).toBe(12500050);
    expect(parseRupeesToPaise("₹ 1250.5")).toBe(125050);
    expect(parseRupeesToPaise("0.1")).toBe(10);
  });
  it("rejects malformed amounts", () => {
    expect(() => parseRupeesToPaise("12.345")).toThrow();
    expect(() => parseRupeesToPaise("abc")).toThrow();
    expect(() => parseRupeesToPaise("")).toThrow();
  });
  it("formats in Indian style and labels balances Dr/Cr", () => {
    expect(formatINR(12500050)).toBe("₹1,25,000.50");
    expect(drCr(100)).toBe("Dr");
    expect(drCr(-100)).toBe("Cr");
    expect(drCr(0)).toBe("");
  });
  it("0.1 + 0.2 style errors cannot occur because amounts are integers", () => {
    expect(parseRupeesToPaise("0.10") + parseRupeesToPaise("0.20")).toBe(30);
  });
});

describe("financial year", () => {
  it("runs 1 April to 31 March", () => {
    expect(financialYearOf("2026-12-16")).toBe("2026-27");
    expect(financialYearOf("2027-03-31")).toBe("2026-27");
    expect(financialYearOf("2027-04-01")).toBe("2027-28");
  });
  it("counts days", () => {
    expect(daysBetween("2026-12-01", "2026-12-16")).toBe(15);
  });
});

describe("double-entry postings", () => {
  it("sales on credit increase the customer receivable (test 5)", () => {
    const b = sale("b1", "INV-1", "2026-12-16", "2027-01-15", 100000, 9000, 0);
    const lines = postSaleBill(b);
    const debtors = lines.filter((l) => l.account === "DEBTORS").reduce((s, l) => s + l.debitPaise - l.creditPaise, 0);
    expect(debtors).toBe(118000);
  });

  it("purchase on credit increases the supplier payable (test 4)", () => {
    const b = purchase("p1", "SUP-1", "2026-12-16", 50000, 4500, 0);
    const lines = postPurchaseBill(b);
    const creditors = lines.filter((l) => l.account === "CREDITORS").reduce((s, l) => s + l.creditPaise - l.debitPaise, 0);
    expect(creditors).toBe(59000);
  });

  it("GST goes to the correct input and output ledgers (test 6)", () => {
    const sLines = postSaleBill(sale("b2", "INV-2", "2026-12-16", "2027-01-15", 100000, 9000, 0));
    const pLines = postPurchaseBill(purchase("p2", "SUP-2", "2026-12-16", 50000, 0, 9000));
    expect(sLines.find((l) => l.account === "OUTPUT_GST")?.creditPaise).toBe(18000);
    expect(pLines.find((l) => l.account === "INPUT_GST")?.debitPaise).toBe(9000);
  });

  it("a supplier payment reduces the selected bank balance (test 1)", () => {
    const lines = postPayment(payment("pay1", "2026-12-16", 20000));
    const bank = lines.filter((l) => l.account === "BANK").reduce((s, l) => s + l.debitPaise - l.creditPaise, 0);
    expect(bank).toBe(-20000);
  });

  it("a customer receipt increases the selected bank balance (test 2)", () => {
    const lines = postReceipt(receipt("rec1", "2026-12-16", 30000));
    const bank = lines.filter((l) => l.account === "BANK").reduce((s, l) => s + l.debitPaise - l.creditPaise, 0);
    expect(bank).toBe(30000);
  });

  it("every posted voucher balances (test 7)", () => {
    const snapshot: DataSnapshot = {
      parties: [customer, supplier],
      bills: [sale("b3", "INV-3", "2026-12-16", "2027-01-15", 100000, 9000), purchase("p3", "SUP-3", "2026-12-17", 40000, 3600)],
      payments: [receipt("r3", "2026-12-18", 50000), payment("p3pay", "2026-12-19", 10000)],
      reminders: [],
    expenses: [],
    attachments: [],
    };
    const journal = buildJournal(snapshot);
    // Whole-book check: total debit must equal total credit.
    assertBalanced(journal);
  });

  it("a bill cannot carry both CGST/SGST and IGST, and CGST must equal SGST", () => {
    expect(() => buildBill("x", { kind: "sale", number: "X", date: "2026-12-16", dueDate: "2026-12-16", partyId: "c", taxablePaise: 100, cgstPaise: 9, sgstPaise: 9, igstPaise: 18 }, NOW)).toThrow(LedgerError);
    expect(() => buildBill("x", { kind: "sale", number: "X", date: "2026-12-16", dueDate: "2026-12-16", partyId: "c", taxablePaise: 100, cgstPaise: 9, sgstPaise: 8, igstPaise: 0 }, NOW)).toThrow(LedgerError);
  });

  it("rejects a due date before the invoice date", () => {
    expect(() => sale("x", "X", "2026-12-16", "2026-12-01", 100)).toThrow(LedgerError);
  });

  it("opening receivable posts Dr Debtors and Cr Capital", () => {
    const lines = postOpeningBalance("c1", 500000, "2026-12-16", "2026-27");
    assertBalanced(lines);
    expect(lines.find((l) => l.account === "DEBTORS")?.debitPaise).toBe(500000);
    expect(lines.find((l) => l.account === "CAPITAL")?.creditPaise).toBe(500000);
  });

  it("opening payable posts Cr Creditors and Dr Capital (increases payables)", () => {
    const lines = postOpeningBalance("s1", -100000, "2026-12-16", "2026-27");
    assertBalanced(lines);
    expect(lines.find((l) => l.account === "CREDITORS")?.creditPaise).toBe(100000);
    expect(lines.find((l) => l.account === "CAPITAL")?.debitPaise).toBe(100000);
  });
});

describe("receivables, reminders and ageing", () => {
  const today = "2026-12-16";

  it("FIFO-allocates receipts to the oldest invoice first", () => {
    const snapshot: DataSnapshot = {
      parties: [customer],
      bills: [sale("a", "A1", "2026-11-01", "2026-11-30", 100000), sale("b", "A2", "2026-12-01", "2026-12-31", 100000)],
      payments: [receipt("r", "2026-12-02", 150000)],
      reminders: [],
    expenses: [],
    attachments: [],
    };
    const open = openItemsByParty(snapshot, "customer");
    expect(open[0].items.map((i) => [i.number, i.remainingPaise])).toEqual([["A2", 50000]]);
    expect(open[0].outstandingPaise).toBe(50000);
  });

  it("buckets ageing by days past due", () => {
    const snapshot: DataSnapshot = {
      parties: [customer],
      bills: [sale("a", "A1", "2026-06-01", "2026-06-15", 10000), sale("b", "A2", "2026-10-01", "2026-10-15", 20000)],
      payments: [],
      reminders: [],
    expenses: [],
    attachments: [],
    };
    const b = ageingBuckets(openItemsByParty(snapshot, "customer"), today);
    expect(b["90+"]).toBe(10000);
    expect(b["61-90"]).toBe(20000);
  });

  it("reminder is due now and then every third day after a send", () => {
    const snapshot: DataSnapshot = {
      parties: [customer],
      bills: [sale("a", "A1", "2026-11-01", "2026-11-30", 100000)],
      payments: [],
      reminders: [],
    expenses: [],
    attachments: [],
    };
    const outstanding = toOutstandingSummary(openItemsByParty(snapshot, "customer"));
    const first = buildReminders({ parties: [customer], outstanding, reminders: [], today });
    expect(first[0].isDue).toBe(true);

    // Sent today (IST 16 Dec): next due 19 Dec, not due on 17 or 18.
    const sentToday = [{ id: "r1", partyId: customer.id, sentAt: "2026-12-16T06:00:00.000Z", outstandingPaise: 118000, channel: "whatsapp" as const }];
    expect(buildReminders({ parties: [customer], outstanding, reminders: sentToday, today: "2026-12-17" })[0].isDue).toBe(false);
    expect(buildReminders({ parties: [customer], outstanding, reminders: sentToday, today: "2026-12-18" })[0].isDue).toBe(false);
    const d19 = buildReminders({ parties: [customer], outstanding, reminders: sentToday, today: "2026-12-19" })[0];
    expect(d19.isDue).toBe(true);
    expect(d19.nextDueOn).toBe(addDays("2026-12-16", REMINDER_INTERVAL_DAYS));
  });

  it("does not remind customers whose invoices are not yet due", () => {
    const snapshot: DataSnapshot = { parties: [customer], bills: [sale("a", "A1", "2026-12-10", "2027-01-09", 100000)], payments: [], reminders: [], expenses: [], attachments: [] };
    expect(buildReminders({ parties: [customer], outstanding: toOutstandingSummary(openItemsByParty(snapshot, "customer")), reminders: [], today })).toHaveLength(0);
  });

  it("builds a WhatsApp link with an Indian country code and an encoded message", () => {
    const link = whatsappLink("98765 43210", reminderMessage({ partyName: "R B", companyName: "Umakant Pandey Iron Steel Works", amountPaise: 118000, invoiceNumbers: ["A1"] }));
    expect(link.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toContain("₹1,180.00");
  });
});

describe("duplicate protection", () => {
  it("blocks the same invoice number for the same party in the same FY", () => {
    const existing = [sale("a", "INV-7", "2026-12-16", "2027-01-15", 1000)];
    const r = checkBillDuplicate({ kind: "sale", number: " inv-7 ", partyId: customer.id, fy: "2026-27", date: "2026-12-17", totalPaise: 1000 }, existing);
    expect(r.blocking.length).toBe(1);
  });

  it("blocks a repeated UTR (test 8)", () => {
    const existing = [receipt("r", "2026-12-16", 50000, "UTR123456789012")];
    const r = checkPaymentDuplicate({ kind: "receipt", partyId: customer.id, utr: "utr 123456789012", amountPaise: 50000, date: "2026-12-17" }, existing);
    expect(r.blocking.length).toBe(1);
  });

  it("warns on a same-amount payment from the same party a day apart", () => {
    const existing = [receipt("r", "2026-12-16", 50000)];
    const r = checkPaymentDuplicate({ kind: "receipt", partyId: customer.id, amountPaise: 50000, date: "2026-12-17" }, existing);
    expect(r.blocking).toHaveLength(0);
    expect(r.warnings).toHaveLength(1);
  });
});

describe("ITC tracking", () => {
  it("requires a note when ITC is not available", () => {
    const b = purchase("p", "SUP-9", "2026-12-16", 10000, 900);
    expect(() => recordItcCheck(b, "not_available", "2026-12-17")).toThrow();
    expect(recordItcCheck(b, "not_available", "2026-12-17", "Supplier has not filed GSTR-1").itcStatus).toBe("not_available");
  });

  it("refuses ITC checks on sales bills", () => {
    expect(() => recordItcCheck(sale("s", "S1", "2026-12-16", "2027-01-15", 100), "available", "2026-12-17")).toThrow();
  });

  it("scores each supplier by the share of checked invoices that reached the portal", () => {
    const bills = [
      recordItcCheck(purchase("p1", "A", "2026-12-01", 1000, 90), "available", "2026-12-17"),
      recordItcCheck(purchase("p2", "B", "2026-12-02", 1000, 90), "not_available", "2026-12-17", "missing"),
      purchase("p3", "C", "2026-12-03", 1000, 90),
    ];
    const [score] = supplierItcScorecard(bills, [supplier]);
    expect(score.invoices).toBe(3);
    expect(score.unchecked).toBe(1);
    expect(score.uploadRatePct).toBe(50);
  });

  it("totals GST by ITC status", () => {
    const bills = [recordItcCheck(purchase("p1", "A", "2026-12-01", 1000, 90), "available", "2026-12-17"), purchase("p2", "B", "2026-12-02", 1000, 90)];
    const t = itcTotals(bills);
    expect(t.available).toBe(180);
    expect(t.unchecked).toBe(180);
  });
});

describe("dashboard", () => {
  it("derives receivables, payables and bank from posted journal lines", () => {
    const snapshot: DataSnapshot = {
      parties: [customer, supplier],
      bills: [sale("s", "S1", "2026-12-16", "2027-01-15", 100000, 9000), purchase("p", "P1", "2026-12-16", 40000, 3600)],
      payments: [receipt("r", "2026-12-17", 20000), payment("q", "2026-12-17", 10000)],
      reminders: [],
    expenses: [],
    attachments: [],
    };
    const d = buildDashboard(snapshot, "2026-12-16", "2026-27");
    expect(d.salesPaise).toBe(100000);
    expect(d.purchasesPaise).toBe(40000);
    expect(d.receivablesPaise).toBe(118000 - 20000);
    // Purchase total = 40000 taxable + 3600 CGST + 3600 SGST = 47200; less 10000 paid.
    expect(d.payablesPaise).toBe(47200 - 10000);
    expect(d.bankPaise).toBe(20000 - 10000);
  });
});
