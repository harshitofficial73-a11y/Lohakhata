import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { createBillAction, createPaymentAction, createExpenseAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Card, Field, inputClass } from "@/components/ui";
import { GST_RATES } from "@/config/company";
import { BillAmountFields } from "@/components/BillAmountFields";
import { AccountSelect } from "@/components/AccountSelect";
import { EXPENSE_CATEGORIES } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

const MODES = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "Other"] as const;

/** Paise to a rupee string for an input box, e.g. 125000 becomes "1250.00". */
const rupees = (paise: number) => (paise / 100).toFixed(2);

/**
 * Admin edits an existing bill, payment or expense. The form posts to the same save action as a new
 * entry, with the record's id, so every check applies again. Reversed entries cannot be changed.
 */
export default async function EditEntryPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const user = await getCurrentUser();
  if (user?.role !== "admin") redirect("/");
  const snapshot = await getStore().snapshot();

  if (kind === "bill") {
    const bill = snapshot.bills.find((b) => b.id === id);
    if (!bill) notFound();
    const isSale = bill.kind === "sale";
    const parties = snapshot.parties.filter((p) =>
      isSale ? p.type === "customer" || p.type === "both" : p.type === "supplier" || p.type === "both",
    );
    const taxable = bill.taxablePaise;
    const rate: number = taxable > 0 ? Math.round(((bill.cgstPaise + bill.sgstPaise + bill.igstPaise) * 100) / taxable) : 18;
    return (
      <Shell title={`Edit ${isSale ? "sales" : "purchase"} bill ${bill.number}`} back={isSale ? "/bills?kind=sale" : "/bills?kind=purchase"}>
        <ActionForm action={createBillAction} submitLabel="Save changes" resetOnSuccess={false}>
          <input type="hidden" name="id" value={bill.id} />
          <input type="hidden" name="kind" value={bill.kind} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={isSale ? "Customer" : "Supplier"}>
              <select name="partyId" required defaultValue={bill.partyId} className={inputClass}>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={isSale ? "Invoice number" : "Supplier invoice number"}>
              <input name="number" required defaultValue={bill.number} className={inputClass} />
            </Field>
            <Field label="Invoice date">
              <input name="date" type="date" required defaultValue={bill.date} className={inputClass} />
            </Field>
            <Field label="Due date">
              <input name="dueDate" type="date" required defaultValue={bill.dueDate} className={inputClass} />
            </Field>
          </div>
          <BillAmountFields
            defaultTaxable={rupees(taxable)}
            defaultRate={(GST_RATES as readonly number[]).includes(rate) ? rate : 18}
            defaultInterState={bill.igstPaise > 0}
            interStateLabel="Inter-state supply (IGST instead of CGST and SGST)"
          />
          {isSale ? (
            <Field label="Delivery location (optional)" hint="Free text">
              <input name="deliveryLocation" defaultValue={bill.deliveryLocation ?? ""} className={inputClass} />
            </Field>
          ) : null}
          <Field label="Description">
            <input name="description" defaultValue={bill.description ?? ""} className={inputClass} />
          </Field>
        </ActionForm>
      </Shell>
    );
  }

  if (kind === "payment") {
    const payment = snapshot.payments.find((p) => p.id === id);
    if (!payment) notFound();
    if (payment.reversalOf || snapshot.payments.some((p) => p.reversalOf === id)) {
      return <Shell title="Reversed payment" back="/payments"><Card>A reversed payment cannot be changed. Its reversal stays in the books.</Card></Shell>;
    }
    const isReceipt = payment.kind === "receipt";
    const parties = snapshot.parties.filter((p) =>
      isReceipt ? p.type === "customer" || p.type === "both" : p.type === "supplier" || p.type === "both",
    );
    return (
      <Shell title={`Edit ${isReceipt ? "receipt" : "payment"}`} back={isReceipt ? "/payments?kind=receipt" : "/payments?kind=payment"}>
        <ActionForm action={createPaymentAction} submitLabel="Save changes" resetOnSuccess={false}>
          <input type="hidden" name="id" value={payment.id} />
          <input type="hidden" name="kind" value={payment.kind} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={isReceipt ? "Customer" : "Supplier"}>
              <select name="partyId" required defaultValue={payment.partyId} className={inputClass}>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (₹)">
              <input name="amount" required inputMode="decimal" defaultValue={rupees(payment.amountPaise)} className={inputClass} />
            </Field>
            <Field label="Date">
              <input name="date" type="date" required defaultValue={payment.date} className={inputClass} />
            </Field>
            <Field label="Mode">
              <select name="mode" defaultValue={payment.mode} className={inputClass}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="UTR (bank reference)">
              <input name="utr" defaultValue={payment.utr ?? ""} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Description">
              <input name="description" defaultValue={payment.description ?? ""} className={inputClass} />
            </Field>
            <AccountSelect accounts={snapshot.accounts ?? []} defaultValue={payment.accountId} />
          </div>
        </ActionForm>
      </Shell>
    );
  }

  if (kind === "expense") {
    const expense = snapshot.expenses.find((e) => e.id === id);
    if (!expense) notFound();
    if (expense.reversalOf || snapshot.expenses.some((e) => e.reversalOf === id)) {
      return <Shell title="Reversed expense" back="/expenses"><Card>A reversed expense cannot be changed. Its reversal stays in the books.</Card></Shell>;
    }
    return (
      <Shell title="Edit expense" back="/expenses">
        <ActionForm action={createExpenseAction} submitLabel="Save changes" resetOnSuccess={false}>
          <input type="hidden" name="id" value={expense.id} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Category">
              <select name="category" required defaultValue={expense.category} className={inputClass}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Paid to">
              <input name="payee" required defaultValue={expense.payee} className={inputClass} />
            </Field>
            <Field label="Amount (₹)">
              <input name="amount" required inputMode="decimal" defaultValue={rupees(expense.amountPaise)} className={inputClass} />
            </Field>
            <Field label="Date">
              <input name="date" type="date" required defaultValue={expense.date} className={inputClass} />
            </Field>
            <Field label="Mode">
              <select name="mode" defaultValue={expense.mode} className={inputClass}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description">
              <input name="description" defaultValue={expense.note ?? ""} className={inputClass} />
            </Field>
            <AccountSelect accounts={snapshot.accounts ?? []} defaultValue={expense.accountId} />
          </div>
        </ActionForm>
      </Shell>
    );
  }

  notFound();
}

function Shell({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <Link href={back} className="inline-block py-1 text-sm text-accent underline">
          Back to list
        </Link>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted">Changes are checked the same way as a new entry. The audit trail records the change.</p>
      </header>
      <Card>{children}</Card>
    </div>
  );
}
