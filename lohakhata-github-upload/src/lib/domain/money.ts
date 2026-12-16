/**
 * All money is stored and computed as integer paise (1 rupee = 100 paise).
 * Floating-point arithmetic is never used for amounts.
 */

export type Paise = number;

const RUPEE_PATTERN = /^\d{1,3}(,?\d{2,3})*(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/;

/** Parses "1,25,000.50", "125000", "1250.5" into paise. Throws on anything else. */
export function parseRupeesToPaise(input: string): Paise {
  const cleaned = input.trim().replace(/^₹\s*/, "");
  if (!RUPEE_PATTERN.test(cleaned)) {
    throw new MoneyError(`Invalid amount: "${input}"`);
  }
  const [whole, frac = ""] = cleaned.replace(/,/g, "").split(".");
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) throw new MoneyError(`Amount too large: "${input}"`);
  return paise;
}

/** Formats paise as Indian-grouped rupees, e.g. ₹1,25,000.00. Sign is not shown; use drCr(). */
export function formatINR(paise: Paise): string {
  const rupees = Math.abs(paise) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/** Labels a signed balance (positive = debit, negative = credit) as Dr/Cr. */
export function drCr(balancePaise: Paise): "Dr" | "Cr" | "" {
  if (balancePaise > 0) return "Dr";
  if (balancePaise < 0) return "Cr";
  return "";
}

export function assertPaise(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new MoneyError(`${label} must be a non-negative whole number of paise`);
  }
}

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}
