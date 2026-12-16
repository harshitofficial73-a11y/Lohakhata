import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { COMPANY } from "@/config/company";
import { LogoMark } from "@/components/Logo";
import { getCurrentUser, supabaseConfigured } from "@/lib/auth/session";
import { signOutAction } from "@/app/auth-actions";

export const metadata: Metadata = {
  title: `${COMPANY.appName} · ${COMPANY.name}`,
  description: "Accounting, bills, payments and ITC tracking",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/logo.svg", apple: "/logo.svg" },
  appleWebApp: { capable: true, title: COMPANY.appName, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1B2A41",
  width: "device-width",
  initialScale: 1,
};

type NavItem = { href: string; label: string; adminOnly?: boolean };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard" },
  { href: "/bills?kind=sale", label: "Sales bills" },
  { href: "/bills?kind=purchase", label: "Purchase bills" },
  { href: "/payments?kind=receipt", label: "Receipts" },
  { href: "/payments?kind=payment", label: "Payments" },
  { href: "/expenses", label: "Expenses" },
  { href: "/evidence", label: "Evidence" },
  { href: "/reminders", label: "Payment reminders" },
  { href: "/itc", label: "ITC tracker" },
  { href: "/parties", label: "Parties" },
  { href: "/approvals", label: "Approvals" },
  { href: "/reports", label: "Reports" },
  { href: "/opening", label: "Opening balances", adminOnly: true },
  { href: "/audit", label: "Audit trail", adminOnly: true },
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const configured = supabaseConfigured();
  const nav = NAV.filter((n) => !n.adminOnly || isAdmin);

  return (
    <html lang="en">
      <body className="min-h-screen md:flex">
        {user ? (
          <aside className="bg-sidebar text-on-sidebar md:w-64 md:min-h-screen md:shrink-0 p-4">
            <div className="flex items-center gap-3">
              <LogoMark />
              <div className="leading-tight">
                <div className="font-semibold">{COMPANY.appName}</div>
                <div className="text-xs text-on-sidebar-muted">{COMPANY.name}</div>
              </div>
            </div>
            <nav className="mt-6 flex flex-wrap gap-1 md:flex-col" aria-label="Main">
              {nav.map((item) => (
                <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-sm text-on-sidebar hover:bg-white/10">
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-6 border-t border-white/10 pt-4 text-xs text-on-sidebar-muted">
              <div className="truncate">{user.email}</div>
              <div className="capitalize">{user.role}{configured ? "" : " · local preview"}</div>
              {configured ? (
                <form action={signOutAction} className="mt-2">
                  <button className="rounded-md px-2 py-1 text-on-sidebar hover:bg-white/10">Sign out</button>
                </form>
              ) : null}
            </div>
          </aside>
        ) : null}
        <main className="flex-1 p-4 md:p-8">
          {!configured ? (
            <div role="status" className="mb-4 rounded-md border border-pending/40 bg-pending/10 px-3 py-2 text-sm text-pending">
              Local preview: not connected to Supabase, so there is no sign-in and data resets when the server restarts.
              Add your Supabase keys to .env.local to store real data.
              <form action="/api/demo/seed" method="post" className="mt-2">
                <button className="rounded-md bg-accent px-3 py-1 text-white">Load labelled demo data</button>
              </form>
            </div>
          ) : null}
          {children}
        </main>
      </body>
    </html>
  );
}
