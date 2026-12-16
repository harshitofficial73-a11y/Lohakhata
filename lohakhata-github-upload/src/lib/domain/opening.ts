import { parseRupeesToPaise } from "./money";
import type { Party } from "./types";

export interface OpeningRow {
  line: number;
  partyName: string;
  partyId: string;
  side: "Dr" | "Cr";
  amountPaise: number; // signed: Dr positive, Cr negative
}

export interface OpeningImport {
  rows: OpeningRow[];
  errors: string[];
  /** Sum of Dr opening receivables and Cr payables. Capital absorbs the difference, so the books always balance. */
  totalDrPaise: number;
  totalCrPaise: number;
}

/**
 * Parses opening balances pasted or uploaded as CSV: "Party name, Dr|Cr, amount".
 * A header row "party,side,amount" is skipped. Every party must already exist.
 * Nothing is written here; the caller applies valid rows only when there are no errors.
 */
export function parseOpeningCsv(text: string, parties: Party[]): OpeningImport {
  const errors: string[] = [];
  const rows: OpeningRow[] = [];
  const byName = new Map(parties.map((p) => [p.name.trim().toLowerCase(), p]));
  const seen = new Set<string>();

  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = i + 1;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const cells = trimmed.split(",").map((c) => c.trim());
    if (cells[0].toLowerCase() === "party" && cells[1]?.toLowerCase() === "side") return;
    if (cells.length !== 3) {
      errors.push(`Line ${line}: expected 3 columns (party, Dr or Cr, amount)`);
      return;
    }
    const [name, sideRaw, amountRaw] = cells;
    const side = sideRaw.toUpperCase() === "CR" ? "Cr" : sideRaw.toUpperCase() === "DR" ? "Dr" : null;
    if (!side) {
      errors.push(`Line ${line}: side must be Dr or Cr, got "${sideRaw}"`);
      return;
    }
    const party = byName.get(name.toLowerCase());
    if (!party) {
      errors.push(`Line ${line}: no party named "${name}". Add it in Parties first.`);
      return;
    }
    if (seen.has(party.id)) {
      errors.push(`Line ${line}: "${name}" appears twice. Give each party one opening balance.`);
      return;
    }
    seen.add(party.id);
    let paise: number;
    try {
      paise = parseRupeesToPaise(amountRaw);
    } catch (e) {
      errors.push(`Line ${line}: ${e instanceof Error ? e.message : "bad amount"}`);
      return;
    }
    if (paise === 0) {
      errors.push(`Line ${line}: amount is zero, leave it out instead`);
      return;
    }
    rows.push({ line, partyName: party.name, partyId: party.id, side, amountPaise: side === "Dr" ? paise : -paise });
  });

  const totalDrPaise = rows.filter((r) => r.amountPaise > 0).reduce((s, r) => s + r.amountPaise, 0);
  const totalCrPaise = rows.filter((r) => r.amountPaise < 0).reduce((s, r) => s - r.amountPaise, 0);
  return { rows, errors, totalDrPaise, totalCrPaise };
}
