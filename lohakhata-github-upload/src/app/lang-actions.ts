"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LANG_COOKIE, normalizeLang } from "@/lib/i18n";

/** Saves the language choice in a cookie and refreshes every page so it takes effect at once. */
export async function setLanguageAction(fd: FormData) {
  const lang = normalizeLang(String(fd.get("lang") ?? ""));
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
