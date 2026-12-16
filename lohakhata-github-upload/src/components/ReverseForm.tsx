"use client";

import { reverseEntryAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { inputClass } from "@/components/ui";

/** Admin-only reversal of an approved payment or expense. Posts an opposite entry; the original stays. */
export function ReverseForm({ kind, id }: { kind: "payment" | "expense"; id: string }) {
  return (
    <details className="text-right">
      <summary className="cursor-pointer text-xs text-payment">Reverse</summary>
      <div className="mt-2 w-72 text-left">
        <ActionForm action={reverseEntryAction} submitLabel="Post reversal">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          <input name="reason" required placeholder="Why is this being reversed?" className={inputClass} />
        </ActionForm>
      </div>
    </details>
  );
}
