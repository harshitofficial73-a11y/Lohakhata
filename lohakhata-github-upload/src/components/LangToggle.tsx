import { setLanguageAction } from "@/app/lang-actions";
import { makeT, type Lang } from "@/lib/i18n";

/** Switches between English and Hindi. Shows the language it switches to. */
export function LangToggle({ lang, className = "" }: { lang: Lang; className?: string }) {
  const t = makeT(lang);
  const next: Lang = lang === "en" ? "hi" : "en";
  return (
    <form action={setLanguageAction} className={className}>
      <input type="hidden" name="lang" value={next} />
      <button
        type="submit"
        aria-label={`${t("nav.language")}: ${next === "hi" ? "हिन्दी" : "English"}`}
        className="rounded-md border border-white/25 px-3 py-2 text-sm font-medium text-on-sidebar hover:bg-white/10"
      >
        {next === "hi" ? "हिन्दी" : "English"}
      </button>
    </form>
  );
}
