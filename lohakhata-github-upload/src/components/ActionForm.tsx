"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";

type Action = (prev: ActionState | null, fd: FormData) => Promise<ActionState>;

/**
 * Wraps a server action in a form. Shows errors, the duplicate-warning confirm step,
 * and clears the form after a successful save.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
}: {
  action: Action;
  submitLabel: string;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4" noValidate>
      {children}

      {state && !state.ok && state.errors?.length ? (
        <div role="alert" className="rounded-md border border-payment/30 bg-payment/5 p-3 text-sm text-payment">
          <ul className="list-disc pl-5">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {state?.needsConfirm && state.warnings?.length ? (
        <div role="alert" className="rounded-md border border-pending/40 bg-pending/5 p-3 text-sm text-pending">
          <ul className="list-disc pl-5">
            {state.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <label className="mt-2 flex items-center gap-2 text-ink">
            <input type="checkbox" name="confirmWarnings" className="h-4 w-4 accent-accent" />
            Yes, save it anyway
          </label>
        </div>
      ) : null}

      {state?.ok && state.message ? (
        <p role="status" className="text-sm text-receipt">
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
