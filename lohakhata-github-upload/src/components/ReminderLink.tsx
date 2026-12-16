"use client";

import { useState } from "react";
import { logReminderAction } from "@/app/actions";

/**
 * Opens WhatsApp with the reminder pre-filled. The anchor is a real link so the
 * browser opens it immediately (no popup blocking); the click also logs the reminder.
 */
export function ReminderLink({ href, partyId, amountPaise }: { href: string; partyId: string; amountPaise: number }) {
  const [logged, setLogged] = useState(false);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={async () => {
        const res = await logReminderAction(partyId, amountPaise);
        if (res.ok) setLogged(true);
      }}
      className="inline-flex items-center rounded-md bg-receipt px-3 py-1.5 text-sm font-medium text-white"
    >
      {logged ? "Sent – open again" : "Send on WhatsApp"}
    </a>
  );
}
