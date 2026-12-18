"use client";

import { useActionState, useEffect, useRef, useTransition, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";
import { makeT, type Lang } from "@/lib/i18n";
import { shrinkPhoto } from "@/lib/photo";

type Action = (prev: ActionState | null, fd: FormData) => Promise<ActionState>;

/**
 * Wraps a server action in a form. Shows errors, the duplicate-warning confirm step,
 * and clears the form after a successful save.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  lang = "en",
  resetOnSuccess = true,
}: {
  action: Action;
  submitLabel: string;
  children: ReactNode;
  lang?: Lang;
  /** Edit forms keep their values after a save; new-entry forms clear. */
  resetOnSuccess?: boolean;
}) {
  const t = makeT(lang);
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [, startTransition] = useTransition();

  // React clears a form after a form action finishes, which wipes what the person typed when a
  // check fails. Submitting through onSubmit keeps the values, and the reset below runs only on success.
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    // Camera photos are shrunk here, so the request stays under the hosting body limit.
    const photo = fd.get("photo");
    if (photo instanceof File && photo.size > 0) fd.set("photo", await shrinkPhoto(photo));
    startTransition(() => formAction(fd));
  }

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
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
            {t("common.saveAnyway")}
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
        {pending ? t("common.saving") : submitLabel}
      </button>
    </form>
  );
}
