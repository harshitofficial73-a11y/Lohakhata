"use client";

import { rejectOrReturnAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { inputClass } from "@/components/ui";

/** Admin: return for correction, or reject, with a reason the entry's author can read. */
export function RejectForm({ kind, id }: { kind: "bill" | "payment" | "expense"; id: string }) {
  return (
    <details className="text-right">
      <summary className="cursor-pointer text-xs text-pending">Return or reject</summary>
      <div className="mt-2 w-72 space-y-2 text-left">
        <ActionForm action={rejectOrReturnAction} submitLabel="Send back">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          <select name="mode" defaultValue="returned" className={inputClass}>
            <option value="returned">Return for correction</option>
            <option value="rejected">Reject</option>
          </select>
          <input name="remark" required placeholder="Reason (required)" className={inputClass} />
        </ActionForm>
      </div>
    </details>
  );
}
