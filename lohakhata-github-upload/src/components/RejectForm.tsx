"use client";

import { rejectOrReturnAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { inputClass } from "@/components/ui";

/**
 * Admin: return for correction, or reject, with a reason the entry's author can read.
 * A party can only be rejected; a rejected party is removed and the reason kept in the audit trail.
 */
export function RejectForm({ kind, id }: { kind: "bill" | "payment" | "expense" | "party"; id: string }) {
  const isParty = kind === "party";
  return (
    <details className="text-right">
      <summary className="cursor-pointer text-xs text-pending">{isParty ? "Reject" : "Return or reject"}</summary>
      <div className="mt-2 w-72 space-y-2 text-left">
        <ActionForm action={rejectOrReturnAction} submitLabel={isParty ? "Reject party" : "Send back"}>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          {isParty ? (
            <input type="hidden" name="mode" value="rejected" />
          ) : (
            <select name="mode" defaultValue="returned" className={inputClass}>
              <option value="returned">Return for correction</option>
              <option value="rejected">Reject</option>
            </select>
          )}
          <input name="remark" required placeholder="Reason (required)" className={inputClass} />
        </ActionForm>
      </div>
    </details>
  );
}
