import { NextRequest, NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { openItemsByParty, toOutstandingSummary } from "@/lib/domain/reports";
import { buildReminders } from "@/lib/domain/reminders";
import { todayIST, financialYearOf } from "@/lib/domain/dates";
import { formatINR } from "@/lib/domain/money";
import { COMPANY } from "@/config/company";

export const dynamic = "force-dynamic";

/**
 * Daily job (see vercel.json). Finds customers whose reminder is due (every 3rd day after the last send).
 * Sends WhatsApp template messages through the WhatsApp Cloud API when WHATSAPP_* env vars are set.
 * Otherwise it runs as a dry run and only reports who would be messaged.
 * Vercel sends "Authorization: Bearer $CRON_SECRET" to this route.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const store = getStore();
  const snapshot = await store.snapshot();
  const today = todayIST();
  const due = buildReminders({
    parties: snapshot.parties,
    outstanding: toOutstandingSummary(openItemsByParty(snapshot, "customer")),
    reminders: snapshot.reminders,
    today,
  }).filter((i) => i.isDue);

  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const template = process.env.WHATSAPP_TEMPLATE;
  const lang = process.env.WHATSAPP_TEMPLATE_LANG ?? "en";
  const version = process.env.WHATSAPP_API_VERSION ?? "v21.0";
  const live = Boolean(token && phoneNumberId && template);

  const results: Array<{ partyId: string; partyName: string; amount: string; status: string }> = [];
  for (const item of due) {
    const amount = formatINR(item.outstandingPaise);
    const phone = toWhatsAppNumber(item.phone ?? "");
    if (!live) {
      results.push({ partyId: item.partyId, partyName: item.partyName, amount, status: "dry run (WhatsApp not configured)" });
      continue;
    }
    if (!phone) {
      results.push({ partyId: item.partyId, partyName: item.partyName, amount, status: "skipped: no phone number" });
      continue;
    }
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: template,
          language: { code: lang },
          components: [{ type: "body", parameters: [{ type: "text", text: item.partyName }, { type: "text", text: amount }] }],
        },
      }),
    });
    if (res.ok) {
      await store.addReminder({
        id: crypto.randomUUID(),
        partyId: item.partyId,
        sentAt: new Date().toISOString(),
        outstandingPaise: item.outstandingPaise,
        channel: "whatsapp_api",
      });
      results.push({ partyId: item.partyId, partyName: item.partyName, amount, status: "sent" });
    } else {
      results.push({ partyId: item.partyId, partyName: item.partyName, amount, status: `failed ${res.status}` });
    }
  }

  await store.audit({
    actor: "cron",
    action: "reminders.run",
    recordId: today,
    detail: { live, due: due.length, financialYear: financialYearOf(today) },
    at: new Date().toISOString(),
  });

  return NextResponse.json({ date: today, live, company: COMPANY.name, due: due.length, results });
}

/** 10-digit numbers are treated as Indian (+91). Returns digits only, as the Cloud API expects. */
function toWhatsAppNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11) return digits;
  return null;
}

