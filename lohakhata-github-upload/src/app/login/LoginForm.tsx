"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { signInAction, type LoginState } from "../../app/auth-actions";
import { LogoMark } from "@/components/Logo";
import { inputClass, Field } from "@/components/ui";
import { makeT, type Lang } from "@/lib/i18n";

function Form({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LoginState | null, FormData>(signInAction, null);
  return (
    <div className="mx-auto mt-10 max-w-sm rounded-xl border border-subtle bg-card p-6 md:mt-16">
      <div className="mb-5 flex items-center gap-3">
        <LogoMark />
        <div>
          <div className="font-semibold">Lohakhata</div>
          <div className="text-xs text-muted">{t("login.subtitle")}</div>
        </div>
      </div>
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={params.get("next") ?? "/"} />
        <Field label={t("login.email")}>
          <input name="email" type="email" autoComplete="username" required className={inputClass} />
        </Field>
        <Field label={t("login.password")}>
          <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
        </Field>
        {state?.error ? (
          <p role="alert" className="text-sm text-payment">
            {state.error}
          </p>
        ) : null}
        <button disabled={pending} className="w-full rounded-md bg-accent px-4 py-3 text-base font-medium text-white disabled:opacity-60 md:py-2 md:text-sm">
          {pending ? t("login.signingIn") : t("login.signIn")}
        </button>
      </form>
    </div>
  );
}

export function LoginForm({ lang }: { lang: Lang }) {
  return (
    <Suspense fallback={null}>
      <Form lang={lang} />
    </Suspense>
  );
}
