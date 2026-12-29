import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { COMPANY } from "@/config/company";
import { LogoMark } from "@/components/Logo";
import { LangToggle } from "@/components/LangToggle";
import { getCurrentUser, supabaseConfigured } from "@/lib/auth/session";
import { signOutAction } from "@/app/auth-actions";
import { getLang } from "@/lib/i18n/server";
import { makeT, type Key } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${COMPANY.appName} · ${COMPANY.name}`,
  description: "Accounting, bills, payments and ITC tracking",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: COMPANY.appName, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1B2A41",
  width: "device-width",
  initialScale: 1,
};

type NavItem = { href: string; key: Key; adminOnly?: boolean };

const NAV: NavItem[] = [
  { href: "/", key: "nav.dashboard" },
  { href: "/bills?kind=sale", key: "nav.salesBills" },
  { href: "/bills?kind=purchase", key: "nav.purchaseBills" },
  { href: "/payments?kind=receipt", key: "nav.receipts" },
  { href: "/payments?kind=payment", key: "nav.payments" },
  { href: "/expenses", key: "nav.expenses" },
  { href: "/bank", key: "nav.bank" },
  { href: "/accounts", key: "nav.accounts" },
  { href: "/evidence", key: "nav.evidence" },
  { href: "/reminders", key: "nav.reminders" },
  { href: "/itc", key: "nav.itc" },
  { href: "/parties", key: "nav.parties" },
  { href: "/approvals", key: "nav.approvals" },
  { href: "/reports", key: "nav.reports" },
  { href: "/opening", key: "nav.opening", adminOnly: true },
  { href: "/audit", key: "nav.audit", adminOnly: true },
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const configured = supabaseConfigured();
  const lang = await getLang();
  const t = makeT(lang);
  const nav = NAV.filter((n) => !n.adminOnly || isAdmin);

  const links = (
    <>
      {nav.map((item) => (
        <Link key={item.href} href={item.href} className="rounded-md px-3 py-3 text-base text-on-sidebar hover:bg-white/10 md:py-2 md:text-sm">
          {t(item.key)}
        </Link>
      ))}
    </>
  );

  const account = user ? (
    <div className="text-xs text-on-sidebar-muted">
      <div className="truncate">{user.email}</div>
      <div className="capitalize">
        {user.role}
        {configured ? "" : ` · ${t("nav.localPreview")}`}
      </div>
      {configured ? (
        <form action={signOutAction} className="mt-2">
          <button className="rounded-md px-3 py-2 text-sm text-on-sidebar hover:bg-white/10">{t("nav.signOut")}</button>
        </form>
      ) : null}
    </div>
  ) : null;

  return (
    <html lang={lang}>
      <body className="min-h-screen md:flex">
        {user ? (
          <aside className="relative bg-sidebar text-on-sidebar md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:overflow-y-auto md:p-4">
            {/* Phone: a compact top bar. The menu wraps onto its own row below it. */}
            <div className="flex flex-wrap items-center gap-2 p-3 md:hidden">
              <input id="nav-toggle" type="checkbox" className="peer sr-only" />
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <LogoMark />
                <div className="min-w-0 leading-tight">
                  <div className="truncate font-semibold">{COMPANY.appName}</div>
                  <div className="truncate text-xs text-on-sidebar-muted">{COMPANY.name}</div>
                </div>
              </div>
              <LangToggle lang={lang} />
              <label
                htmlFor="nav-toggle"
                className="cursor-pointer rounded-md border border-white/25 px-3 py-2 text-sm font-medium hover:bg-white/10"
              >
                ☰ {t("nav.menu")}
              </label>
              <div className="hidden w-full border-t border-white/10 pt-3 peer-checked:block">
                <nav className="grid gap-1" aria-label="Main">
                  {links}
                </nav>
                <div className="mt-4 border-t border-white/10 pt-3">{account}</div>
              </div>
            </div>

            {/* Desktop: full sidebar. */}
            <div className="hidden md:block">
              <div className="flex items-center gap-3">
                <LogoMark />
                <div className="leading-tight">
                  <div className="font-semibold">{COMPANY.appName}</div>
                  <div className="text-xs text-on-sidebar-muted">{COMPANY.name}</div>
                </div>
              </div>
              <LangToggle lang={lang} className="mt-4" />
              <nav className="mt-6 flex flex-col gap-1" aria-label="Main">
                {links}
              </nav>
              <div className="mt-6 border-t border-white/10 pt-4">{account}</div>
            </div>
          </aside>
        ) : null}
        <main className="min-w-0 flex-1 p-4 md:p-8">
          {!configured ? (
            <div role="status" className="mb-4 rounded-md border border-pending/40 bg-pending/10 px-3 py-2 text-sm text-pending">
              {t("nav.localPreviewNotice")}
              <form action="/api/demo/seed" method="post" className="mt-2">
                <button className="rounded-md bg-accent px-3 py-2 text-sm text-white">{t("nav.loadDemo")}</button>
              </form>
            </div>
          ) : null}
          {children}
        </main>
      </body>
    </html>
  );
}
