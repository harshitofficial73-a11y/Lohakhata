import type { Paise } from "./money";
import { addDays, todayIST } from "./dates";
import type { Party, ReminderLog } from "./types";

/** Customers are chased every third day until their overdue amount is cleared. */
export const REMINDER_INTERVAL_DAYS = 3;

export interface OutstandingSummary {
  partyId: string;
  outstandingPaise: Paise;
  oldestDueDate: string;
  invoiceNumbers: string[];
}

export interface ReminderItem {
  partyId: string;
  partyName: string;
  phone?: string;
  outstandingPaise: Paise;
  oldestDueDate: string;
  daysOverdue: number;
  invoiceNumbers: string[];
  lastSentOn?: string; // IST date of the most recent reminder
  nextDueOn: string; // date the next reminder falls due
  isDue: boolean; // nextDueOn <= today
  hasPhone: boolean;
}

/** IST calendar date of a stored ISO timestamp. */
export function istDateOf(isoTimestamp: string): string {
  return todayIST(new Date(isoTimestamp));
}

export function buildReminders(args: {
  parties: Party[];
  outstanding: OutstandingSummary[];
  reminders: ReminderLog[];
  today: string;
}): ReminderItem[] {
  const partyById = new Map(args.parties.map((p) => [p.id, p]));
  const items: ReminderItem[] = [];

  for (const o of args.outstanding) {
    if (o.outstandingPaise <= 0) continue;
    const party = partyById.get(o.partyId);
    if (!party) continue;
    const overdue = o.oldestDueDate < args.today;
    if (!overdue) continue;

    const sent = args.reminders
      .filter((r) => r.partyId === o.partyId)
      .map((r) => istDateOf(r.sentAt))
      .sort();
    const lastSentOn = sent.length ? sent[sent.length - 1] : undefined;
    const nextDueOn = lastSentOn ? addDays(lastSentOn, REMINDER_INTERVAL_DAYS) : args.today;

    items.push({
      partyId: party.id,
      partyName: party.name,
      phone: party.phone,
      outstandingPaise: o.outstandingPaise,
      oldestDueDate: o.oldestDueDate,
      daysOverdue: daysSince(o.oldestDueDate, args.today),
      invoiceNumbers: o.invoiceNumbers,
      lastSentOn,
      nextDueOn,
      isDue: nextDueOn <= args.today,
      hasPhone: Boolean(party.phone),
    });
  }

  return items.sort((a, b) => Number(b.isDue) - Number(a.isDue) || b.daysOverdue - a.daysOverdue);
}

function daysSince(from: string, to: string): number {
  return Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Message the operator sends. Kept short and plain so it reads well on WhatsApp. */
export function reminderMessage(args: {
  partyName: string;
  companyName: string;
  amountPaise: Paise;
  invoiceNumbers: string[];
}): string {
  const rupees = (args.amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const invoices = args.invoiceNumbers.slice(0, 5).join(", ");
  return [
    `Namaste ${args.partyName},`,
    `This is a reminder from ${args.companyName}. Our records show ₹${rupees} pending${invoices ? ` against invoice(s) ${invoices}` : ""}.`,
    "Kindly arrange the payment at your earliest convenience. If you have already paid, please share the UTR so we can update our books.",
    "Thank you.",
  ].join("\n");
}

/**
 * wa.me link that opens WhatsApp on the operator's phone with the message filled in.
 * Phone is stored with country code; a 10-digit number is treated as Indian.
 */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}
