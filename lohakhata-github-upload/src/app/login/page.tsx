"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { signInAction, type LoginState } from "../auth-actions";
import { LogoMark } from "@/components/Logo";
import { inputClass, Field } from "@/components/ui";

function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LoginState | null, FormData>(signInAction, null);
  return (
    <div className="mx-auto mt-16 max-w-sm rounded-xl border border-subtle bg-card p-6">
      <div className="mb-5 flex items-center gap-3">
        <LogoMark />
        <div>
          <div className="font-semibold">Lohakhata</div>
          <div className="text-xs text-muted">Sign in to your books</div>
        </div>
      </div>
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={params.get("next") ?? "/"} />
        <Field label="Email">
          <input name="email" type="email" autoComplete="username" required className={inputClass} />
        </Field>
        <Field label="Password">
          <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
        </Field>
        {state?.error ? (
          <p role="alert" className="text-sm text-payment">
            {state.error}
          </p>
        ) : null}
        <button disabled={pending} className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}


export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
