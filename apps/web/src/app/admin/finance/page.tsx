import type { Metadata } from "next";
import { AlertTriangle, Banknote, CircleDollarSign, Landmark, RefreshCw } from "lucide-react";
import { Money } from "@/components/finance/money";
import {
  AdminEmpty,
  AdminNote,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStat,
  AdminStatGrid,
  AdminTableShell,
  ADMIN_TH,
  ADMIN_THEAD_ROW,
  ADMIN_TR,
  ADMIN_TD,
} from "@/components/admin/admin-ui";
import { Badge, Card, CardContent } from "@/components/ui/primitives";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const metadata: Metadata = { title: "Finance", robots: { index: false } };

type Repayment = {
  id: string;
  amount_kobo: string;
  paid_at: string;
  provider_reference: string;
  loan_applications: { reference: string } | null;
};

type ReconciliationRun = {
  id: string;
  kind: string;
  status: string;
  checked: number;
  exceptions: number;
  started_at: string;
};

type ReconciliationException = {
  id: string;
  kind: string;
  entity_type: string;
  entity_id: string | null;
  severity: string;
  detail: string | null;
  created_at: string;
  resolved_at: string | null;
};

function day(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminFinancePage() {
  await requireUser();
  const permissions = await getPermissions();
  const canRead = permissions.includes("finance:read") || permissions.includes("loans:read");

  if (!canRead) {
    return (
      <AdminPage>
        <AdminPageHeader eyebrow="Treasury" title="Finance" icon={Landmark} />
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            You need the <code className="text-[0.75rem]">finance:read</code> permission to view
            reconciliation data.
          </CardContent>
        </Card>
      </AdminPage>
    );
  }

  const admin = createSupabaseAdminClient();
  const [{ data: repaymentData }, { data: runData }, { data: exceptionData }, { data: scheduleData }] =
    await Promise.all([
      admin
        .from("loan_repayments")
        .select("id, amount_kobo, paid_at, provider_reference, loan_applications(reference)")
        .order("paid_at", { ascending: false })
        .limit(25),
      admin
        .from("reconciliation_runs")
        .select("id, kind, status, checked, exceptions, started_at")
        .order("started_at", { ascending: false })
        .limit(5),
      admin
        .from("reconciliation_exceptions")
        .select("id, kind, entity_type, entity_id, severity, detail, created_at, resolved_at")
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(10),
      admin.from("loan_repayment_schedules").select("total_kobo, paid_kobo, status"),
    ]);

  const repayments = (repaymentData ?? []) as unknown as Repayment[];
  const runs = (runData ?? []) as ReconciliationRun[];
  const exceptions = (exceptionData ?? []) as ReconciliationException[];
  const schedules = (scheduleData ?? []) as Array<{ total_kobo: string; paid_kobo: string; status: string }>;

  const collected = repayments.reduce((sum, entry) => sum + BigInt(entry.amount_kobo), 0n);
  const outstanding = schedules
    .filter((entry) => entry.status !== "paid")
    .reduce((sum, entry) => sum + BigInt(entry.total_kobo) - BigInt(entry.paid_kobo), 0n);

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Treasury"
        title="Finance"
        description="Verified repayments and reconciliation health. Every figure comes from a ledger query."
        icon={Landmark}
        badges={<Badge variant="neutral">Staff only</Badge>}
      />

      <AdminStatGrid>
        <AdminStat
          icon={CircleDollarSign}
          label="Verified repayments"
          value={<Money value={collected} dimDecimals />}
          hint={`last ${repayments.length} records`}
          tone="success"
        />
        <AdminStat
          icon={Banknote}
          label="Outstanding loans"
          value={<Money value={outstanding} dimDecimals />}
          hint="across unpaid instalments"
          tone="warning"
        />
        <AdminStat
          icon={AlertTriangle}
          label="Open exceptions"
          value={exceptions.length}
          hint="unresolved reconciliation findings"
          tone="danger"
        />
        <AdminStat
          icon={RefreshCw}
          label="Reconciliation runs"
          value={runs.length}
          hint="most recent five"
          tone="info"
        />
      </AdminStatGrid>

      <AdminSection title="Repayments" description="Provider-verified, newest first.">
        {repayments.length === 0 ? (
          <AdminEmpty
            icon={CircleDollarSign}
            title="No verified repayments yet"
            description="Repayments appear after the provider confirms them."
          />
        ) : (
          <AdminTableShell minWidth="38rem">
            <thead>
              <tr className={ADMIN_THEAD_ROW}>
                <th className={ADMIN_TH}>Loan</th>
                <th className={ADMIN_TH}>Amount</th>
                <th className={ADMIN_TH}>Paid</th>
                <th className={ADMIN_TH}>Reference</th>
              </tr>
            </thead>
            <tbody>
              {repayments.map((repayment) => (
                <tr key={repayment.id} className={ADMIN_TR}>
                  <td className={`${ADMIN_TD} font-mono text-[0.625rem] text-muted`}>
                    {repayment.loan_applications?.reference ?? "—"}
                  </td>
                  <td className={`${ADMIN_TD} text-[0.8125rem] font-semibold text-ink-900`}>
                    <Money value={BigInt(repayment.amount_kobo)} decimals={0} />
                  </td>
                  <td className={`${ADMIN_TD} text-[0.75rem] text-muted`}>{day(repayment.paid_at)}</td>
                  <td className={`${ADMIN_TD} font-mono text-[0.625rem] text-subtle`}>
                    {repayment.provider_reference.slice(-10)}
                  </td>
                </tr>
              ))}
            </tbody>
          </AdminTableShell>
        )}
      </AdminSection>

      <AdminSection title="Reconciliation runs" description="Automated checks and what they found.">
        {runs.length === 0 ? (
          <AdminEmpty
            icon={RefreshCw}
            title="No reconciliation runs yet"
            description="Scheduled checks will record their results here."
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-line">
                {runs.map((run) => (
                  <li
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <span className="text-[0.75rem] text-ink-900">
                      <span className="font-medium capitalize">{run.kind.replace(/_/g, " ")}</span> ·{" "}
                      {day(run.started_at)}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-[0.6875rem] text-muted">
                        {run.checked} checked · {run.exceptions} exceptions
                      </span>
                      <Badge variant={run.status === "completed" ? "success" : "warning"}>
                        {run.status}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </AdminSection>

      <AdminSection
        title="Unresolved exceptions"
        description="Findings stay open until a finance officer resolves them."
      >
        {exceptions.length === 0 ? (
          <AdminEmpty
            icon={AlertTriangle}
            title="Nothing open"
            description="No unresolved reconciliation findings right now."
          />
        ) : (
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-line">
                {exceptions.map((exception) => (
                  <li key={exception.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium text-ink-900">
                        {exception.kind} · {exception.entity_type}{" "}
                        <span className="font-mono text-[0.625rem] text-subtle">
                          {exception.entity_id?.slice(0, 12) ?? ""}
                        </span>
                      </span>
                      <Badge variant={exception.severity === "high" ? "danger" : "warning"}>
                        {exception.severity}
                      </Badge>
                    </div>
                    {exception.detail ? (
                      <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted">
                        {exception.detail}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </AdminSection>

      <AdminNote icon={Landmark}>
        Repayments are only shown after provider verification. Reconciliation findings are left open
        until a finance officer resolves them; this page never edits ledger rows.
      </AdminNote>
    </AdminPage>
  );
}
