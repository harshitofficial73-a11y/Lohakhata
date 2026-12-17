import { getLang } from "@/lib/i18n/server";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const lang = await getLang();
  return <LoginForm lang={lang} />;
}
