import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { formatINR } from "@/lib/domain/money";
import { Card, Empty } from "@/components/ui";
import { ApproveButton } from "@/components/ApproveButton";
import { RejectForm } from "@/components/RejectForm";

export const dynamic = "force-dynamic";

const STATUS_LABEL = { pending: "Pending approval", approved: "Approved", rejected: "Rejected", returned: "Returned for correction" } as const;
const STATUS_TONE = { pending: "text-pending", approved: "text-receipt", rejected: "text-payment", returned: "text-payment" } as const;

export default async function ApprovalsPage() {
  const user = await getCurrentUser();
  const store = getStore();
  const snapshot = await store.snapshot();
  // Parties waiting for approval are not in the snapshot, so they are read separately.
  const unapprovedParties = await store.listUnapprovedParties();
  const isAdmin = user?.role === "admin";
  const partyName = (id: string) => snapshot.parties.find((p) => p.id === id)?.name ?? "—";

  // Admins see everything waiting. Operators see their own entries and where each one stands.
  type Row = { key: string; kind: "bill" | "payment" | "expense" | "party"; id: string; date: string; label: string; party: string; amount: number; approval: keyof typeof STATUS_LABEL; by: string; remark?: string };
  const partyRows: Row[] = unapprovedParties.map((p) => ({
    key: `q${p.id}`,
    kind: "party" as const,
    id: p.id,
    date: (p.approvedAt ?? "").slice(0, 10) || "—",
    label: `New party · ${p.type}${p.creditDays ? ` · ${p.creditDays} days credit` : ""}`,
    party: p.name,
    amount: Math.abs(p.openingBalancePaise),
    approval: p.approval,
    by: p.createdBy,
    remark: p.remark,
  }));
  const rows: Row[] = [
    ...partyRows,
    ...snapshot.bills.map((b) => ({ key: `b${b.id}`, kind: "bill" as const, id: b.id, date: b.date, label: `${b.kind === "sale" ? "Sales" : "Purchase"} bill ${b.number}`, party: partyName(b.partyId), amount: b.totalPaise, approval: b.approval, by: b.createdBy, remark: b.remark })),
    ...snapshot.payments.map((p) => ({ key: `p${p.id}`, kind: "payment" as const, id: p.id, date: p.date, label: `${p.kind === "receipt" ? "Receipt" : "Payment"}${p.utr ? ` · UTR ${p.utr}` : ""}`, party: partyName(p.partyId), amount: p.amountPaise, approval: p.approval, by: p.createdBy, remark: p.remark })),
    ...snapshot.expenses.map((e) => ({ key: `e${e.id}`, kind: "expense" as const, id: e.id, date: e.date, label: `Expense · ${e.category}`, party: e.payee, amount: e.amountPaise, approval: e.approval, by: e.createdBy, remark: e.remark })),
  ]
    .filter((r) => (isAdmin ? r.approval === "pending" : user ? r.by === user.email : false))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{isAdmin ? "Approvals" : "My entries"}</h1>
        <p className="text-sm text-muted">
          {isAdmin
            ? "Operator entries wait here until approved. Approving posts them to the books. Returned or rejected entries need a reason."
            : "Entries you submitted, and whether they have been approved. Returned entries carry the reason to fix."}
        </p>
      </header>

      <Card title={isAdmin ? `Waiting for approval (${rows.length})` : `Your entries (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{isAdmin ? "Nothing waiting. All entries are approved." : "You have not submitted any entries yet."}</Empty>
        ) : (
          <ul className="divide-y divide-subtle">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="font-medium">{r.label}</div>
                  <div className="text-xs text-muted">
                    {r.date} · {r.party} · by {r.by}
                  </div>
                  {r.remark ? <div className="mt-1 text-xs text-payment">Reason: {r.remark}</div> : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="tabular-nums font-medium">{formatINR(r.amount)}</span>
                  <span className={`text-xs ${STATUS_TONE[r.approval]}`}>{STATUS_LABEL[r.approval]}</span>
                  {isAdmin && r.approval === "pending" ? (
                    <div className="flex flex-col items-end gap-2">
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
