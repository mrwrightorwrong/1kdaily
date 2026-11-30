import type { Metadata } from "next";
import { Money } from "@/components/finance/money";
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
      <div className="space-y-3">
        <h1 className="text-[1.5rem] font-semibold text-ink-900">Finance</h1>
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            You need the finance:read permission to view reconciliation data.
          </CardContent>
        </Card>
      </div>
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
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Finance</h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Verified repayments and reconciliation health. Every figure comes from a ledger query.
          </p>
        </div>
        <Badge variant="neutral">Staff only</Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">
            Verified repayments
          </p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            <Money value={collected} dimDecimals />
          </p>
          <p className="mt-0.5 text-[0.625rem] text-muted">last {repayments.length} records</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Outstanding loans</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            <Money value={outstanding} dimDecimals />
          </p>
          <p className="mt-0.5 text-[0.625rem] text-muted">across unpaid instalments</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Open exceptions</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{exceptions.length}</p>
          <p className="mt-0.5 text-[0.625rem] text-muted">unresolved reconciliation findings</p>
        </Card>
      </div>

      <section className="space-y-2">
        <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-ink-900">
          Repayments
        </h2>
        <Card>
          <CardContent className="p-0">
            {repayments.length === 0 ? (
              <p className="p-8 text-center text-[0.8125rem] text-muted">No verified repayments yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[38rem] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.08em] text-subtle">
                      <th className="px-4 py-3 font-semibold">Loan</th>
                      <th className="px-4 py-3 font-semibold">Amount</th>
                      <th className="px-4 py-3 font-semibold">Paid</th>
                      <th className="px-4 py-3 font-semibold">Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {repayments.map((repayment) => (
                      <tr key={repayment.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-3 font-mono text-[0.625rem] text-muted">
                          {repayment.loan_applications?.reference ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-[0.8125rem] font-semibold text-ink-900">
                          <Money value={BigInt(repayment.amount_kobo)} decimals={0} />
                        </td>
                        <td className="px-4 py-3 text-[0.75rem] text-muted">{day(repayment.paid_at)}</td>
                        <td className="px-4 py-3 font-mono text-[0.625rem] text-subtle">
                          {repayment.provider_reference.slice(-10)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-2">
        <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-ink-900">
          Reconciliation runs
        </h2>
        <Card>
          <CardContent className="p-0">
            {runs.length === 0 ? (
              <p className="p-8 text-center text-[0.8125rem] text-muted">No reconciliation runs yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {runs.map((run) => (
                  <li
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <span className="text-[0.75rem] text-ink-900">
                      {run.kind} · {day(run.started_at)}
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
            )}
          </CardContent>
        </Card>
      </section>

      {exceptions.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-ink-900">
            Unresolved exceptions
          </h2>
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-line">
                {exceptions.map((exception) => (
                  <li key={exception.id} className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[0.75rem] font-medium text-ink-900">
                        {exception.kind} · {exception.entity_type}{" "}
                        {exception.entity_id?.slice(0, 12) ?? ""}
                      </span>
                      <Badge variant={exception.severity === "high" ? "danger" : "warning"}>
                        {exception.severity}
                      </Badge>
                    </div>
                    {exception.detail ? (
                      <p className="mt-1 text-[0.6875rem] text-muted">{exception.detail}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      ) : null}

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Repayments are only shown after provider verification. Reconciliation findings are left
        open until a finance officer resolves them; this page never edits ledger rows.
      </p>
    </div>
  );
}
