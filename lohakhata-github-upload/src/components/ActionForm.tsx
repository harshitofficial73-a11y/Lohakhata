"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ActionState } from "@/app/actions";
import { makeT, type Lang } from "@/lib/i18n";
import { shrinkPhoto } from "@/lib/photo";

type Action = (prev: ActionState | null, fd: FormData) => Promise<ActionState>;

/** Largest request we send. Above this the hosting platform refuses it, so we say so before sending. */
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

/**
 * Wraps a server action in a form. Shows errors, the duplicate-warning confirm step,
 * and clears the form after a successful save.
 *
 * The action is called directly, not through React's form-action hook. That way a request that
 * fails before the server answers (too large, no connection) is caught here and shown as a message,
 * instead of the page quietly changing.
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
  const [state, setState] = useState<ActionState | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Keeps what the person typed when a check fails; the form is reset only after a successful save.
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setState(null);
    try {
      const fd = new FormData(e.currentTarget);
      // Camera photos are shrunk first, so the request stays under the hosting limit.
      const photo = fd.get("photo");
      if (photo instanceof File && photo.size > 0) fd.set("photo", await shrinkPhoto(photo));

      let bytes = 0;
      fd.forEach((v) => {
        if (v instanceof File) bytes += v.size;
        else bytes += new Blob([v]).size;
      });
      if (bytes > MAX_REQUEST_BYTES) {
        setState({ ok: false, errors: ["The attached photo is too large even after shrinking. Try a PDF, or take the photo again closer to the page."] });
        return;
      }

      const res = await action(null, fd);
      setState(res);
      if (res.ok && resetOnSuccess) formRef.current?.reset();
    } catch (err) {
      console.error("Save failed", err);
      const raw = err instanceof Error ? err.message : String(err);
      const friendly = /too large|413|exceed|body|JSON|Unexpected token|Failed to fetch|NetworkError/i.test(raw)
        ? "Could not send the entry. Check the connection and try again. If a photo is attached, try a smaller photo."
        : `Could not save: ${raw}`;
      setState({ ok: false, errors: [friendly] });
    } finally {
      setPending(false);
    }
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
