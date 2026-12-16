import type { Bill, BillKind, Payment } from "./types";
import type { Paise } from "./money";
import { daysBetween } from "./dates";

export interface DuplicateReport {
  /** Hard stops: the entry cannot be saved. */
  blocking: string[];
  /** Soft warnings: shown on the review screen, the operator may still save. */
  warnings: string[];
}

const normalise = (s: string) => s.trim().replace(/\s+/g, "").toUpperCase();

export function checkBillDuplicate(
  input: { kind: BillKind; number: string; partyId: string; fy: string; date: string; totalPaise: Paise },
  existing: Bill[],
): DuplicateReport {
  const report: DuplicateReport = { blocking: [], warnings: [] };
  const num = normalise(input.number);

  const sameInvoice = existing.find(
    (b) =>
      b.kind === input.kind && b.partyId === input.partyId && b.fy === input.fy && normalise(b.number) === num,
  );
  if (sameInvoice) {
    report.blocking.push(
      `Invoice ${input.number} is already recorded for this party in ${input.fy} (${sameInvoice.date}).`,
    );
  }

  const near = existing.find(
    (b) =>
      b.kind === input.kind &&
      b.partyId === input.partyId &&
      b.totalPaise === input.totalPaise &&
      Math.abs(daysBetween(b.date, input.date)) <= 3 &&
      normalise(b.number) !== num,
  );
  if (near) {
    report.warnings.push(
      `Same party and amount as invoice ${near.number} dated ${near.date}. Check it is not a repeat.`,
    );
  }
  return report;
}

export function checkPaymentDuplicate(
  input: { kind: Payment["kind"]; partyId: string; utr?: string; amountPaise: Paise; date: string },
  existing: Payment[],
  opts: { overrideReason?: string } = {},
): DuplicateReport {
  const report: DuplicateReport = { blocking: [], warnings: [] };

  if (input.utr) {
    const ref = normalise(input.utr);
    const same = existing.find((p) => p.kind === input.kind && p.utr && normalise(p.utr) === ref);
    if (same && !opts.overrideReason) {
      report.blocking.push(
        `UTR ${input.utr} is already recorded on ${same.date} for ${same.amountPaise / 100}. An admin override with a reason is needed to post it again.`,
      );
    }
  }

  const near = existing.find(
    (p) =>
      p.kind === input.kind &&
      p.partyId === input.partyId &&
      p.amountPaise === input.amountPaise &&
      Math.abs(daysBetween(p.date, input.date)) <= 1,
  );
  if (near) {
    report.warnings.push(`A ${input.kind} of the same amount from this party exists on ${near.date}.`);
  }
  return report;
}

export function hasBlocking(r: DuplicateReport): boolean {
  return r.blocking.length > 0;
}
