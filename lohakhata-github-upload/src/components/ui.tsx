import type { ReactNode } from "react";
import { formatINR, drCr, type Paise } from "@/lib/domain/money";

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-subtle bg-card p-4 md:p-5 ${className}`}>
      {title ? (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/** A money figure. Balances show Dr/Cr; receipts/positive values are green, payments/negative red. */
export function Money({ paise, signed = false, tone }: { paise: Paise; signed?: boolean; tone?: "in" | "out" | "neutral" }) {
  const color = tone === "in" ? "text-receipt" : tone === "out" ? "text-payment" : "text-ink";
  const label = signed ? drCr(paise) : "";
  return (
    <span className={`tabular-nums ${color}`}>
      {formatINR(paise)}
      {label ? <span className="ml-1 text-xs text-muted">{label}</span> : null}
    </span>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "in" | "out" | "pending" | "neutral" }) {
  const color = tone === "in" ? "text-receipt" : tone === "out" ? "text-payment" : tone === "pending" ? "text-pending" : "text-ink";
  return (
    <div className="min-w-0 rounded-xl border border-subtle bg-card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-1 break-words text-lg font-semibold tabular-nums md:text-xl ${color}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

/** Horizontal bars for a set of values, scaled to the largest. */
export function BarList({ rows, format }: { rows: Array<{ label: string; value: number; tone?: "in" | "out" }>; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm md:grid-cols-[7rem_minmax(0,1fr)_auto] md:gap-3">
          <span className="truncate text-muted">{r.label}</span>
          <span className="h-3 rounded bg-hover">
            <span
              className={`block h-3 rounded ${r.tone === "out" ? "bg-payment" : "bg-receipt"}`}
              style={{ width: `${(Math.abs(r.value) / max) * 100}%` }}
            />
          </span>
          <span className="tabular-nums">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-control/60 p-4 text-sm text-muted">{children}</p>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

/** Inputs are 16px on phones so the browser does not zoom in when a field is tapped. */
export const inputClass =
  "w-full rounded-md border border-control bg-card px-3 py-2.5 text-base text-ink focus:outline-none focus:ring-2 focus:ring-accent md:py-2 md:text-sm";
