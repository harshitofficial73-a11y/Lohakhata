import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { Card, Empty } from "@/components/ui";
import { ApproveButton } from "@/components/ApproveButton";
import { RejectForm } from "@/components/RejectForm";

export const dynamic = "force-dynamic";

const STATUS_LABEL = { pending: "Pending approval", approved: "Approved", rejected: "Rejected", returned: "Returned for correction" } as const;
const STATUS_TONE = { pending: "text-pending", approved: "text-receipt", rejected: "text-payment", returned: "text-payment" } as const;

type Kind = "bill" | "payment" | "expense" | "party";

interface FileLink {
  id: string;
  filename: string;
  category: string;
  url: string;
}

interface Row {
  key: string;
  kind: Kind;
  id: string;
  date: string;
  label: string;
  party: string;
  amount: number;
  approval: keyof typeof STATUS_LABEL;
  by: string;
  remark?: string;
  details: string[];
  files: FileLink[];
}

export default async function ApprovalsPage() {
  const user = await getCurrentUser();
  const store = getStore();
  const snapshot = await store.snapshot();
  // Parties waiting for approval are not in the snapshot, so they are read separately.
  const unapprovedParties = await store.listUnapprovedParties();
  const isAdmin = user?.role === "admin";
  const partyName = (id: string) => snapshot.parties.find((p) => p.id === id)?.name ?? "—";

  // Evidence files for each entry, with a link to open the file.
  const filesFor = async (targetId: string): Promise<FileLink[]> =>
    Promise.all(
      snapshot.attachments
        .filter((a) => a.targetId === targetId)
        .map(async (a) => ({ id: a.id, filename: a.filename, category: a.category, url: await store.evidenceUrl(a.storagePath) })),
    );

  const partyRows: Row[] = unapprovedParties.map((p) => ({
    key: `q${p.id}`,
    kind: "party" as const,
    id: p.id,
    date: "—",
    label: `New party · ${p.type}${p.creditDays ? ` · ${p.creditDays} days credit` : ""}`,
    party: p.name,
    amount: Math.abs(p.openingBalancePaise),
    approval: p.approval,
    by: p.createdBy,
    remark: p.remark,
    details: [
      `Opening balance ${formatINR(Math.abs(p.openingBalancePaise))} ${p.openingBalancePaise < 0 ? "Cr" : "Dr"}`,
      p.phone ? `Phone +${p.phone}` : "",
      p.gstin ? `GSTIN ${p.gstin}` : "",
    ].filter(Boolean),
    files: [],
  }));

  const billRows: Row[] = await Promise.all(
    snapshot.bills.map(async (b) => ({
      key: `b${b.id}`,
      kind: "bill" as const,
      id: b.id,
      date: b.date,
      label: `${b.kind === "sale" ? "Sales" : "Purchase"} bill ${b.number}`,
      party: partyName(b.partyId),
      amount: b.totalPaise,
      approval: b.approval,
      by: b.createdBy,
      remark: b.remark,
      details: [
        `Taxable ${formatINR(b.taxablePaise)}`,
        `GST ${formatINR(b.cgstPaise + b.sgstPaise + b.igstPaise)}${b.igstPaise ? " (IGST)" : ""}`,
        `Total ${formatINR(b.totalPaise)}`,
        `Due ${b.dueDate}`,
        b.description ? `Description: ${b.description}` : "",
        b.deliveryLocation ? `Delivered to: ${b.deliveryLocation}` : "",
      ].filter(Boolean),
      files: await filesFor(b.id),
    })),
  );

  const paymentRows: Row[] = await Promise.all(
    snapshot.payments.map(async (p) => ({
      key: `p${p.id}`,
      kind: "payment" as const,
      id: p.id,
      date: p.date,
      label: `${p.kind === "receipt" ? "Receipt" : "Payment"}${p.utr ? ` · UTR ${p.utr}` : ""}`,
      party: partyName(p.partyId),
      amount: p.amountPaise,
      approval: p.approval,
      by: p.createdBy,
      remark: p.remark,
      details: [`Mode ${p.mode}`, p.description ? `Description: ${p.description}` : ""].filter(Boolean),
      files: await filesFor(p.id),
    })),
  );

  const expenseRows: Row[] = await Promise.all(
    snapshot.expenses.map(async (e) => ({
      key: `e${e.id}`,
      kind: "expense" as const,
      id: e.id,
      date: e.date,
      label: `Expense · ${e.category}`,
      party: e.payee,
      amount: e.amountPaise,
      approval: e.approval,
      by: e.createdBy,
      remark: e.remark,
      details: [`Mode ${e.mode}`, e.note ? `Note: ${e.note}` : ""].filter(Boolean),
      files: await filesFor(e.id),
    })),
  );

  // Admins see everything waiting. Operators see their own entries and where each one stands.
  const rows: Row[] = [...partyRows, ...billRows, ...paymentRows, ...expenseRows]
    .filter((r) => (isAdmin ? r.approval === "pending" : user ? r.by === user.email : false))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{isAdmin ? "Approvals" : "My entries"}</h1>
        <p className="text-sm text-muted">
          {isAdmin
            ? "Operator entries wait here until approved. Check the details and the attached file, then approve, or return or reject with a reason."
            : "Entries you submitted, and whether they have been approved. Returned entries carry the reason to fix."}
        </p>
      </header>

      <Card title={isAdmin ? `Waiting for approval (${rows.length})` : `Your entries (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{isAdmin ? "Nothing waiting. All entries are approved." : "You have not submitted any entries yet."}</Empty>
        ) : (
          <ul className="divide-y divide-subtle">
            {rows.map((r) => (
              <li key={r.key} className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0 space-y-1">
                  <div className="font-medium">{r.label}</div>
                  <div className="text-sm text-muted">
                    {r.date} · {r.party} · entered by {r.by}
                  </div>
                  {r.details.length > 0 ? (
                    <ul className="space-y-0.5 text-sm">
                      {r.details.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  ) : null}
                  {r.files.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {r.files.map((f) => (
                        <a
                          key={f.id}
                          href={f.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-control px-2 py-1 text-xs text-accent"
                        >
                          Open file: {f.filename} ({f.category})
                        </a>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-muted">No file attached</div>
                  )}
                  {r.remark ? <div className="pt-1 text-xs text-payment">Reason: {r.remark}</div> : null}
                </div>
                <div className="flex flex-col items-start gap-2 md:items-end">
                  <span className="tabular-nums text-lg font-semibold">{formatINR(r.amount)}</span>
                  <span className={`text-xs ${STATUS_TONE[r.approval]}`}>{STATUS_LABEL[r.approval]}</span>
                  {isAdmin && r.approval === "pending" ? (
                    <div className="flex flex-col items-start gap-2 md:items-end">
                      <ApproveButton kind={r.kind} id={r.id} />
                      <RejectForm kind={r.kind} id={r.id} />
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
