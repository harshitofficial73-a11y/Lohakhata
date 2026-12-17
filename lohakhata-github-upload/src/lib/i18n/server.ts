import { cookies } from "next/headers";
import { LANG_COOKIE, normalizeLang, type Lang } from "./index";

/** The language the person picked. English until they switch. */
export async function getLang(): Promise<Lang> {
  return normalizeLang((await cookies()).get(LANG_COOKIE)?.value);
}
