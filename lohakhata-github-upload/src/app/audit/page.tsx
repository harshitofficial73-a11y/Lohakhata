import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth/session";
import { Card, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") {
    return (
      <Card title="Audit trail">
        <Empty>Only an admin can view the audit trail.</Empty>
      </Card>
    );
  }
  const rows = await getStore().listAudit(300);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Audit trail</h1>
        <p className="text-sm text-muted">Every create, approval, reversal, upload, ITC check, export and opening-balance change. Entries cannot be edited or deleted.</p>
      </header>
      <Card title={`Latest ${rows.length} events`}>
        {rows.length === 0 ? (
          <Empty>No events yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Who</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Record</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{new Date(r.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                    <td className="py-2 pr-3">{r.actor}</td>
                    <td className="py-2 pr-3 font-mono">{r.action}</td>
                    <td className="py-2 pr-3 font-mono">{r.recordId.slice(0, 12)}</td>
                    <td className="py-2 font-mono text-muted">{JSON.stringify(r.detail)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
