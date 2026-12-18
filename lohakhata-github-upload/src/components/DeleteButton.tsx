"use client";

import { useState, useTransition } from "react";
import { deleteRecordAction } from "@/app/actions";

/**
 * Admin only. Asks first, then deletes. The server refuses while other entries depend on the record,
 * and the audit trail keeps what was deleted.
 */
export function DeleteButton({
  kind,
  id,
  label = "Delete",
}: {
  kind: "party" | "bill" | "payment" | "expense";
  id: string;
  label?: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Delete this? It cannot be undone. The audit trail keeps a record of it.")) return;
          start(async () => {
            const res = await deleteRecordAction(kind, id);
            setMessage(res.ok ? null : (res.errors?.[0] ?? "Could not delete"));
          });
        }}
        className="rounded-md border border-payment/40 px-2 py-1 text-xs text-payment disabled:opacity-60"
      >
        {pending ? "Deleting…" : label}
      </button>
      {message ? <span className="max-w-xs text-right text-xs text-payment">{message}</span> : null}
    </div>
  );
}
