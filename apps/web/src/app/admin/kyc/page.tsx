import type { Metadata } from "next";
import { CheckCircle2, Clock3, Fingerprint, ShieldCheck } from "lucide-react";
import { IdentityDecisionForm } from "@/components/admin/identity-decision";
import {
  AdminAlert,
  AdminEmpty,
  AdminNote,
  AdminPage,
  AdminPageHeader,
  AdminStat,
  AdminStatGrid,
  AdminTableShell,
  ADMIN_TH,
  ADMIN_THEAD_ROW,
  ADMIN_TR,
  ADMIN_TD,
} from "@/components/admin/admin-ui";
import { Badge, Card, CardContent } from "@/components/ui/primitives";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getPermissions, requireUser } from "@/server/auth/session";

export const metadata: Metadata = {
  title: "Identity verification",
  robots: { index: false, follow: false },
};

type QueueRow = {
  readonly document_id: string;
  readonly user_id: string;
  readonly full_name: string;
  readonly kind: "bvn" | "nin";
  readonly status: string;
  readonly last4: string;
  readonly match_result: string | null;
  readonly submitted_at: string;
  readonly attempt_count: number;
};

export default async function AdminKycPage() {
  await requireUser();
  const permissions = await getPermissions();

  if (!permissions.includes("kyc:read")) {
    return (
      <AdminPage>
        <AdminPageHeader eyebrow="Compliance" title="Identity verification" icon={Fingerprint} />
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            Your account does not hold the{" "}
            <code className="text-[0.75rem]">kyc:read</code> permission.
          </CardContent>
        </Card>
      </AdminPage>
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_identity_queue", { p_limit: 50 });
  const queue = (data ?? []) as QueueRow[];
  const needsReview = queue.filter((row) => row.status === "needs_review").length;
  const matched = queue.filter((row) => row.match_result === "match").length;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Compliance"
        title="Identity verification"
        description="Masked review queue. The underlying BVN/NIN is never available to staff."
        icon={Fingerprint}
        badges={
          <Badge variant={queue.length > 0 ? "warning" : "success"}>{queue.length} pending</Badge>
        }
      />

      <AdminStatGrid className="sm:grid-cols-3 xl:grid-cols-3">
        <AdminStat icon={Clock3} label="In queue" value={queue.length} tone="warning" />
        <AdminStat icon={ShieldCheck} label="Needs review" value={needsReview} tone="info" />
        <AdminStat icon={CheckCircle2} label="Matched" value={matched} tone="success" />
      </AdminStatGrid>

      <AdminNote icon={ShieldCheck} tone="brand">
        Records show the last four digits only. Viewing or deciding a record writes an entry to the
        audit log with your account as actor.
      </AdminNote>

      {error ? (
        <AdminAlert>Could not load the queue: {error.message}</AdminAlert>
      ) : queue.length === 0 ? (
        <AdminEmpty
          icon={Fingerprint}
          title="Nothing waiting"
          description="Submitted identities will appear here for a decision."
        />
      ) : (
        <AdminTableShell minWidth="52rem">
          <thead>
            <tr className={ADMIN_THEAD_ROW}>
              <th className={ADMIN_TH}>Customer</th>
              <th className={ADMIN_TH}>Document</th>
              <th className={ADMIN_TH}>Match</th>
              <th className={ADMIN_TH}>Status</th>
              <th className={ADMIN_TH}>Submitted</th>
              <th className={ADMIN_TH}>Decision</th>
            </tr>
          </thead>
          <tbody>
            {queue.map((row) => (
              <tr key={row.document_id} className={`${ADMIN_TR} align-top`}>
                <td className={ADMIN_TD}>
                  <p className="text-[0.8125rem] font-medium text-ink-900">
                    {row.full_name || "Unnamed customer"}
                  </p>
                  <p className="font-mono text-[0.625rem] text-subtle">{row.user_id.slice(0, 8)}…</p>
                </td>
                <td className={ADMIN_TD}>
                  <p className="text-[0.8125rem] font-medium uppercase text-ink-900">{row.kind}</p>
                  <p className="text-[0.6875rem] text-subtle">•••• {row.last4}</p>
                </td>
                <td className={`${ADMIN_TD} text-[0.75rem] text-muted`}>{row.match_result ?? "—"}</td>
                <td className={ADMIN_TD}>
                  <Badge variant={row.status === "needs_review" ? "warning" : "neutral"}>
                    {row.status.replace(/_/g, " ")}
                  </Badge>
                  <p className="mt-1 text-[0.5625rem] text-subtle">Attempt {row.attempt_count}</p>
                </td>
                <td className={`${ADMIN_TD} text-[0.6875rem] text-muted`}>
                  {new Date(row.submitted_at).toLocaleString("en-NG", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className={ADMIN_TD}>
                  <IdentityDecisionForm documentId={row.document_id} />
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTableShell>
      )}
    </AdminPage>
  );
}
