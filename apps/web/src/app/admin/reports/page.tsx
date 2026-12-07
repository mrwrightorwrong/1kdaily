import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileText, HandCoins, PiggyBank, Receipt, Wallet } from "lucide-react";
import {
  AdminAlert,
  AdminNote,
  AdminPage,
  AdminPageHeader,
  AdminRestricted,
} from "@/components/admin/admin-ui";
import { Badge, Card, CardContent, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const metadata: Metadata = {
  title: "Reports",
  robots: { index: false, follow: false },
};

function isoDate(value: string | null, fallback: string): string | null {
  if (!value) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : value;
}

function countOf(result: { count: number | null; error: unknown }): number | null {
  return result.error ? null : (result.count ?? 0);
}

const REPORTS = [
  {
    type: "savings",
    title: "Savings plans",
    description:
      "Every plan created in the period with paid, scheduled and missed amounts per plan.",
    icon: PiggyBank,
    dateLabel: "created",
  },
  {
    type: "withdrawals",
    title: "Withdrawals",
    description:
      "Requests in the period with decision, reason, payout reference and paid date.",
    icon: Wallet,
    dateLabel: "requested",
  },
  {
    type: "loans",
    title: "Loan applications",
    description:
      "Applications in the period with requested amount, latest offer, status and disbursement.",
    icon: HandCoins,
    dateLabel: "created",
  },
  {
    type: "repayments",
    title: "Repayments",
    description: "Repayments received in the period with application reference and provider details.",
    icon: Receipt,
    dateLabel: "paid",
  },
] as const;

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();

  if (!permissions.includes("reports:export")) {
    return <AdminRestricted permission="reports:export" />;
  }

  const query = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const defaultFrom = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  let from = isoDate(query.from ?? null, defaultFrom);
  let to = isoDate(query.to ?? null, today);

  if (!from || !to || from > to) {
    from = defaultFrom;
    to = today;
  }

  const start = new Date(`${from}T00:00:00+01:00`);
  const end = new Date(`${to}T00:00:00+01:00`);
  end.setUTCDate(end.getUTCDate() + 1);

  const admin = createSupabaseAdminClient();
  const [savings, withdrawals, loans, repayments] = await Promise.all([
    admin
      .from("savings_plans")
      .select("id", { count: "exact", head: true })
      .gte("created_at", start.toISOString())
      .lt("created_at", end.toISOString()),
    admin
      .from("withdrawal_requests")
      .select("id", { count: "exact", head: true })
      .gte("requested_at", start.toISOString())
      .lt("requested_at", end.toISOString()),
    admin
      .from("loan_applications")
      .select("id", { count: "exact", head: true })
      .gte("created_at", start.toISOString())
      .lt("created_at", end.toISOString()),
    admin
      .from("loan_repayments")
      .select("id", { count: "exact", head: true })
      .gte("paid_at", start.toISOString())
      .lt("paid_at", end.toISOString()),
  ]);

  const counts: Record<(typeof REPORTS)[number]["type"], number | null> = {
    savings: countOf(savings),
    withdrawals: countOf(withdrawals),
    loans: countOf(loans),
    repayments: countOf(repayments),
  };
  const totalRecords = Object.values(counts).reduce<number>(
    (sum, count) => sum + (count ?? 0),
    0,
  );

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Exports"
        title="Reports"
        description="Download the records behind the numbers. Every export is written to the audit log with your account and the date range."
        icon={FileText}
        badges={
          <>
            <Badge variant="neutral">CSV · audited</Badge>
            <Badge variant="brand">{totalRecords} records in range</Badge>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-2 p-3">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label>
              <span className="text-[0.625rem] font-medium text-muted">From</span>
              <input
                type="date"
                name="from"
                defaultValue={from}
                max={to}
                className="mt-1 block h-9 rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
              />
            </label>
            <label>
              <span className="text-[0.625rem] font-medium text-muted">To</span>
              <input
                type="date"
                name="to"
                defaultValue={to}
                min={from}
                className="mt-1 block h-9 rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
              />
            </label>
            <button className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>Apply</button>
          </form>
          <span className="text-[0.625rem] text-subtle">
            Dates use West Africa Time (UTC+1).
          </span>
        </CardContent>
      </Card>

      {Object.values(counts).some((count) => count === null) ? (
        <AdminAlert>Some record counts could not be loaded. Exports may still be available.</AdminAlert>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {REPORTS.map((report) => {
          const Icon = report.icon;
          const count = counts[report.type];
          const href = `/admin/reports/export?type=${report.type}&from=${from}&to=${to}`;

          return (
            <Card key={report.type} className="group flex flex-col transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-raised">
              <CardContent className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                      <Icon className="size-4" strokeWidth={1.9} aria-hidden />
                    </span>
                    <div>
                      <p className="text-[0.9375rem] font-semibold text-ink-900">{report.title}</p>
                      <p className="mt-0.5 text-[0.625rem] text-subtle">
                        {count === null
                          ? "Count unavailable"
                          : `${count} record${count === 1 ? "" : "s"} ${report.dateLabel} in this range`}
                      </p>
                    </div>
                  </div>
                  <FileText className="size-4 shrink-0 text-subtle" aria-hidden />
                </div>

                <p className="flex-1 text-[0.6875rem] leading-relaxed text-muted">
                  {report.description}
                </p>

                <Link
                  href={href}
                  className={cn(buttonVariants({ variant: "primary", size: "sm" }), "self-start")}
                >
                  <Download className="size-3.5" aria-hidden />
                  Download CSV
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <AdminNote icon={FileText}>
        Amounts are in naira. Exports contain customer name and email, plan or loan references and
        financial amounts. BVN/NIN, identity documents, ledger entries and passwords are never
        included. CSV cells are quoted and formula-prefixed values are neutralised for safe opening
        in a spreadsheet.
      </AdminNote>
    </AdminPage>
  );
}
