import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { Money } from "@/components/finance/money";
import { RepaymentForm } from "@/components/loans/repayment-form";
import { Badge, Card, CardContent, EmptyState, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { requireProfile } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Repayments" };

type Installment = {
  id: string;
  application_id: string;
  installment_number: number;
  due_date: string;
  principal_kobo: string;
  interest_kobo: string;
  total_kobo: string;
  paid_kobo: string;
  status: string;
  loan_applications: { reference: string; status: string } | null;
};

type Repayment = {
  id: string;
  amount_kobo: string;
  paid_at: string;
  provider_reference: string;
  loan_applications: { reference: string } | null;
};

const VARIANT: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = {
  paid: "success",
  due: "warning",
  overdue: "danger",
  partially_paid: "info",
  upcoming: "neutral",
  rescheduled: "neutral",
};

function date(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function RepaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string; pending?: string; error?: string }>;
}) {
  const profile = await requireProfile();
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [{ data }, { data: repaymentData }] = await Promise.all([
    supabase
      .from("loan_repayment_schedules")
      .select(
        "id, application_id, installment_number, due_date, principal_kobo, interest_kobo, total_kobo, paid_kobo, status, loan_applications(reference, status)",
      )
      .eq("user_id", profile.id)
      .order("due_date", { ascending: true })
      .limit(120),
    supabase
      .from("loan_repayments")
      .select("id, amount_kobo, paid_at, provider_reference, loan_applications(reference)")
      .eq("user_id", profile.id)
      .order("paid_at", { ascending: false })
      .limit(8),
  ]);

  const installments = (data ?? []) as unknown as Installment[];
  const repayments = (repaymentData ?? []) as unknown as Repayment[];

  const outstanding = installments
    .filter((entry) => entry.status !== "paid")
    .reduce((total, entry) => total + BigInt(entry.total_kobo) - BigInt(entry.paid_kobo), 0n);

  const next = installments.find((entry) => entry.status !== "paid");

  const byApplication = new Map<string, Installment[]>();
  for (const entry of installments) {
    const group = byApplication.get(entry.application_id) ?? [];
    group.push(entry);
    byApplication.set(entry.application_id, group);
  }

  const payable = Array.from(byApplication.entries())
    .map(([applicationId, entries]) => {
      const application = entries[0]?.loan_applications;
      const due = entries
        .filter((entry) => entry.status !== "paid")
        .reduce((total, entry) => total + BigInt(entry.total_kobo) - BigInt(entry.paid_kobo), 0n);
      return { applicationId, reference: application?.reference ?? "", status: application?.status ?? "", due };
    })
    .filter((entry) => entry.status === "disbursed" && entry.due > 0n);

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Repayments</h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            The schedule created when your loan was disbursed, and the payments made against it.
          </p>
        </div>
        <Link href="/app/loans" className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
          My loans
        </Link>
      </div>

      {query.paid ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          Payment verified. Your repayment schedule has been updated.
        </div>
      ) : null}
      {query.pending ? (
        <div role="status" className="rounded-xl border border-warn-500/25 bg-warn-50 px-3.5 py-3 text-[0.75rem] text-[#7a5300]">
          We have not received confirmation yet. Nothing has been recorded; refresh shortly.
        </div>
      ) : null}
      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}

      {installments.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Receipt}
              title="No repayment schedule"
              description="A schedule appears here once a loan is disbursed. Nothing is owed before that."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Outstanding</p>
              <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
                <Money value={outstanding} dimDecimals />
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Next payment</p>
              <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
                {next ? (
                  <Money value={BigInt(next.total_kobo) - BigInt(next.paid_kobo)} dimDecimals />
                ) : (
                  "—"
                )}
              </p>
              <p className="mt-0.5 text-[0.625rem] text-muted">
                {next ? `due ${date(next.due_date)}` : "All settled"}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Installments</p>
              <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
                {installments.filter((entry) => entry.status === "paid").length}
                <span className="ml-1 text-[0.75rem] font-medium text-muted">
                  of {installments.length}
                </span>
              </p>
            </Card>
          </div>

          {payable.map((entry) => (
            <Card key={entry.applicationId}>
              <CardContent className="space-y-3 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[0.875rem] font-medium text-ink-900">
                      Pay towards {entry.reference || "your loan"}
                    </p>
                    <p className="mt-0.5 text-[0.6875rem] text-muted">
                      Outstanding: <Money value={entry.due} decimals={0} />
                    </p>
                  </div>
                  <Badge variant="info">Secure payment</Badge>
                </div>
                <div className="max-w-sm">
                  <RepaymentForm
                    applicationId={entry.applicationId}
                    reference={entry.reference || "your loan"}
                    defaultAmount={(Number(entry.due) / 100).toFixed(2)}
                  />
                </div>
              </CardContent>
            </Card>
          ))}

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[46rem] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.08em] text-subtle">
                      <th className="px-4 py-3 font-semibold">#</th>
                      <th className="px-4 py-3 font-semibold">Due</th>
                      <th className="px-4 py-3 font-semibold">Principal</th>
                      <th className="px-4 py-3 font-semibold">Interest</th>
                      <th className="px-4 py-3 font-semibold">Total</th>
                      <th className="px-4 py-3 font-semibold">Paid</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {installments.map((entry) => (
                      <tr key={entry.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-3 text-[0.6875rem] text-subtle">{entry.installment_number}</td>
                        <td className="px-4 py-3 text-[0.75rem] text-muted">{date(entry.due_date)}</td>
                        <td className="px-4 py-3 text-[0.8125rem] text-ink-900">
                          <Money value={BigInt(entry.principal_kobo)} decimals={0} />
                        </td>
                        <td className="px-4 py-3 text-[0.8125rem] text-ink-900">
                          <Money value={BigInt(entry.interest_kobo)} decimals={0} />
                        </td>
                        <td className="px-4 py-3 text-[0.8125rem] font-semibold text-ink-900">
                          <Money value={BigInt(entry.total_kobo)} decimals={0} />
                        </td>
                        <td className="px-4 py-3 text-[0.8125rem] text-muted">
                          <Money value={BigInt(entry.paid_kobo)} decimals={0} />
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={VARIANT[entry.status] ?? "neutral"}>
                            {entry.status.replace(/_/g, " ")}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {repayments.length > 0 ? (
            <Card>
              <CardContent className="p-0">
                <p className="border-b border-line px-4 py-3 text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-subtle">
                  Recent payments
                </p>
                <ul className="divide-y divide-line">
                  {repayments.map((repayment) => (
                    <li
                      key={repayment.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <span className="text-[0.75rem] font-medium text-ink-900">
                        <Money value={BigInt(repayment.amount_kobo)} decimals={0} />
                      </span>
                      <span className="text-[0.625rem] text-subtle">
                        {repayment.loan_applications?.reference ?? ""} · {date(repayment.paid_at)} ·{" "}
                        {repayment.provider_reference.slice(-8)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
