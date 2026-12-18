"use client";

import { useState, useTransition } from "react";
import { approveAction } from "@/app/actions";

/** One-click approval. The server checks the approver is an admin and posts the entry to the books. */
export function ApproveButton({ kind, id }: { kind: "bill" | "payment" | "expense" | "party"; id: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending || message !== null}
        onClick={() =>
          start(async () => {
            const res = await approveAction(kind, id);
            setMessage(res.ok ? "Approved" : (res.errors?.[0] ?? "Failed"));
          })
        }
        className="rounded-md bg-receipt px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Approving…" : "Approve"}
      </button>
      {message ? <span className="text-xs text-muted">{message}</span> : null}
    </div>
  );
}
