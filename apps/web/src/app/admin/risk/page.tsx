import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Lock, ShieldAlert, TrendingUp } from "lucide-react";
import { Money } from "@/components/finance/money";
import { Badge, Card, CardContent, CardHeader, CardTitle, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const metadata: Metadata = {
  title: "Risk",
  robots: { index: false, follow: false },
};

type Snapshot = {
  overdue_installments: string;
  overdue_amount_kobo: string;
  overdue_applications: string;
  oldest_overdue: string | null;
  savings_behind_plans: string;
  savings_shortfall_kobo: string;
  assessments_30d: string;
  eligible_30d: string;
  top_binding_constraint: string | null;
};

type OverdueRow = {
  schedule_id: string;
  application_id: string;
  reference: string;
  email: string | null;
  first_name: string;
  last_name: string;
  due_date: string;
  days_overdue: number;
  amount_kobo: string;
  status: string;
};

type BehindRow = {
  plan_id: string;
  email: string | null;
  first_name: string;
  last_name: string;
  plan_name: string;
  paid_kobo: string;
  due_kobo: string;
  status: string;
};

type RiskConfig = {
  overdueWarningDays: number;
  overdueCriticalDays: number;
  savingsShortfallWarningPercent: number;
  savingsShortfallCriticalPercent: number;
  kycStaleDays: number;
  guarantorStaleDays: number;
  collateralStaleDays: number;
};

type RiskPolicy = {
  version: string;
  config: RiskConfig;
};

type RiskFlags = {
  policy_version: string;
  overdue_warning: string;
  overdue_critical: string;
  savings_warning: string;
  savings_critical: string;
  kyc_stale: string;
  guarantor_stale: string;
  collateral_stale: string;
};

function severity(
  value: number,
  warning: number,
  critical: number,
): "critical" | "warning" | null {
  if (value >= critical) return "critical";
  if (value >= warning) return "warning";
  return null;
}

const CONSTRAINT_LABELS: Record<string, string> = {
  multiplier: "Savings multiplier",
  savings: "Eligible savings",
  affordability: "Affordability",
  dti: "Debt-to-income",
  policy: "Policy ceiling",
  risk: "Risk ceiling",
  eligibility: "Eligibility requirements",
};

function day(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function countOf(result: { count: number | null; error: unknown }): number | null {
  return result.error ? null : (result.count ?? 0);
}

function nameOf(row: { first_name: string; last_name: string; email: string | null }): string {
  return [row.first_name, row.last_name].filter(Boolean).join(" ") || row.email || "Customer";
}

export default async function AdminRiskPage() {
  await requireUser();
  const permissions = await getPermissions();

  if (!permissions.includes("loans:read")) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
          <Lock className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 className="mt-4 text-[1.25rem] font-semibold text-ink-900">Restricted</h1>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          Your account does not hold the <code className="text-[0.75rem]">loans:read</code>{" "}
          permission.
        </p>
        <Link href="/admin" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-5")}>
          Back to console
        </Link>
      </div>
    );
  }

  const canKyc = permissions.includes("kyc:read");
  const canWrite = permissions.includes("config:write");
  const admin = createSupabaseAdminClient();

  const emptyCount = Promise.resolve({ count: 0, error: null });
  const [
    policyResult,
    snapshotResult,
    overdueResult,
    behindResult,
    guarantors,
    collateral,
    kycQueue,
    flagsResult,
  ] = await Promise.all([
    admin
      .from("risk_policies")
      .select("version, config")
      .eq("is_active", true)
      .maybeSingle(),
    admin.rpc("admin_risk_snapshot"),
    admin.rpc("admin_risk_overdue", { p_limit: 20 }),
    admin.rpc("admin_savings_overview", {
      p_search: null,
      p_status: null,
      p_attention: true,
      p_limit: 6,
    }),
    admin
      .from("guarantors")
      .select("id", { count: "exact", head: true })
      .in("status", ["invited", "accepted"]),
    admin
      .from("collateral_records")
      .select("id", { count: "exact", head: true })
      .in("status", ["submitted", "pending_verification", "under_review"]),
    canKyc
      ? admin
          .from("identity_documents")
          .select("id", { count: "exact", head: true })
          .in("status", ["pending", "needs_review"])
      : emptyCount,
    admin.rpc("admin_risk_flags"),
  ]);

  const policy = (policyResult.data as unknown as RiskPolicy | null) ?? null;
  const config = policy?.config ?? null;
  const flags = ((flagsResult.data ?? []) as RiskFlags[])[0] ?? null;
  const snapshot = ((snapshotResult.data ?? []) as Snapshot[])[0] ?? null;
  const overdue = (overdueResult.data ?? []) as OverdueRow[];
  const behind = (behindResult.data ?? []) as BehindRow[];
  const guarantorCount = countOf(guarantors);
  const collateralCount = countOf(collateral);
  const kycCount = canKyc ? countOf(kycQueue) : null;
  const kycStaleCount = canKyc && flags ? Number(flags.kyc_stale) : null;
  const error = snapshotResult.error ?? overdueResult.error ?? behindResult.error;
  const criticalFlags = flags ? Number(flags.overdue_critical) + Number(flags.savings_critical) : 0;
  const warningFlags = flags ? Number(flags.overdue_warning) + Number(flags.savings_warning) : 0;

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Risk</h1>
          <p className="mt-1 max-w-2xl text-[0.8125rem] text-muted">
            Raw indicators plus attention flags from the active risk policy. Flags never block or
            restrict an account; staff still make every decision.
          </p>
        </div>
        <Badge variant="neutral">Flags · read only</Badge>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          Could not load risk indicators: {error.message}
        </div>
      ) : null}

      {policy && flags ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="size-4 text-warn-600" aria-hidden />
            <span className="text-[0.75rem] font-medium text-ink-900">Policy {policy.version}</span>
            <Badge variant={criticalFlags > 0 ? "danger" : "success"}>
              {criticalFlags} critical
            </Badge>
            <Badge variant={warningFlags > 0 ? "warning" : "neutral"}>
              {warningFlags} warning
            </Badge>
            {canKyc && kycStaleCount ? (
              <span className="text-[0.6875rem] text-subtle">
                {kycStaleCount} review{kycStaleCount === 1 ? "" : "s"} older than{" "}
                {config?.kycStaleDays ?? 7} days
              </span>
            ) : null}
          </div>
          {canWrite ? (
            <Link
              href="/admin/settings/risk"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            >
              Configure policy
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-3">
          <p className="text-[0.6875rem] text-muted">
            No active risk policy. Flags are off; the figures below are raw indicators only.
          </p>
          {canWrite ? (
            <Link
              href="/admin/settings/risk"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            >
              Create a policy
            </Link>
          ) : null}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Overdue installments</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {snapshot ? Number(snapshot.overdue_installments) : "—"}
          </p>
          <p className="mt-0.5 text-[0.625rem] text-subtle">
            {snapshot ? <Money value={BigInt(snapshot.overdue_amount_kobo)} decimals={0} /> : ""} unpaid
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Loans with overdue</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {snapshot ? Number(snapshot.overdue_applications) : "—"}
          </p>
          <p className="mt-0.5 text-[0.625rem] text-subtle">
            oldest {snapshot ? day(snapshot.oldest_overdue) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Live plans behind</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {snapshot ? Number(snapshot.savings_behind_plans) : "—"}
          </p>
          <p className="mt-0.5 text-[0.625rem] text-subtle">
            {snapshot ? <Money value={BigInt(snapshot.savings_shortfall_kobo)} decimals={0} /> : ""} short
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">
            {canKyc ? "KYC review queue" : "Eligibility checks (30d)"}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[1.375rem] font-semibold text-ink-900">
            {canKyc ? (kycCount ?? "—") : snapshot ? Number(snapshot.assessments_30d) : "—"}
            {canKyc && kycStaleCount ? (
              <span className="text-[0.625rem] font-medium text-warn-700">
                {kycStaleCount} over {config?.kycStaleDays ?? 7} days
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 text-[0.625rem] text-subtle">
            {canKyc
              ? "pending or needing review"
              : snapshot
                ? `${Number(snapshot.eligible_30d)} eligible`
                : ""}
          </p>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Overdue installments</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Unpaid schedule rows past their due date, oldest first.
              </p>
            </div>
            <AlertTriangle className="size-4 text-warn-600" aria-hidden />
          </CardHeader>
          <CardContent className="space-y-2">
            {overdue.length === 0 ? (
              <p className="rounded-lg bg-canvas px-3 py-4 text-center text-[0.75rem] text-muted">
                No overdue installments in the stored schedules.
              </p>
            ) : (
              overdue.map((row) => (
                <div key={row.schedule_id} className="rounded-lg border border-line bg-canvas px-3 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[0.75rem] font-semibold text-ink-900">
                        {nameOf(row)}
                        <span className="ml-2 text-[0.625rem] font-medium text-subtle">
                          {row.reference}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[0.625rem] text-subtle">
                        Due {day(row.due_date)} · {row.days_overdue} day
                        {row.days_overdue === 1 ? "" : "s"} overdue · {row.status.replace(/_/g, " ")}
                        {config ? (
                          <>
                            {" "}
                            <SeverityBadge
                              level={severity(
                                row.days_overdue,
                                config.overdueWarningDays,
                                config.overdueCriticalDays,
                              )}
                            />
                          </>
                        ) : null}
                      </p>
                    </div>
                    <p className="text-[0.8125rem] font-semibold text-ink-900">
                      <Money value={BigInt(row.amount_kobo)} decimals={0} />
                    </p>
                  </div>
                </div>
              ))
            )}
            <Link href="/admin/loans" className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-brand-700 hover:underline">
              Open loan pipeline <ArrowUpRight className="size-3" aria-hidden />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Savings behind schedule</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Live plans paying below the amount scheduled to date.
              </p>
            </div>
            <TrendingUp className="size-4 text-brand-700" aria-hidden />
          </CardHeader>
          <CardContent className="space-y-2">
            {behind.length === 0 ? (
              <p className="rounded-lg bg-canvas px-3 py-4 text-center text-[0.75rem] text-muted">
                Every live plan is paid up to date.
              </p>
            ) : (
              behind.map((row) => {
                const shortfall = BigInt(row.due_kobo) - BigInt(row.paid_kobo);
                const shortfallPercent =
                  BigInt(row.due_kobo) > 0n
                    ? Number((shortfall * 100n) / BigInt(row.due_kobo))
                    : 0;
                return (
                  <div key={row.plan_id} className="flex items-start justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
                    <div>
                      <p className="text-[0.75rem] font-semibold text-ink-900">{nameOf(row)}</p>
                      <p className="mt-0.5 text-[0.625rem] text-subtle">
                        {row.plan_name} · {row.status} · {shortfallPercent}% behind
                        {config ? (
                          <>
                            {" "}
                            <SeverityBadge
                              level={severity(
                                shortfallPercent,
                                config.savingsShortfallWarningPercent,
                                config.savingsShortfallCriticalPercent,
                              )}
                            />
                          </>
                        ) : null}
                      </p>
                    </div>
                    <p className="text-right text-[0.8125rem] font-semibold text-ink-900">
                      <Money value={shortfall > 0n ? shortfall : 0n} decimals={0} />
                      <span className="block text-[0.5625rem] font-medium text-subtle">behind</span>
                    </p>
                  </div>
                );
              })
            )}
            <Link href="/admin/savings" className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-brand-700 hover:underline">
              Open savings oversight <ArrowUpRight className="size-3" aria-hidden />
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Review queues</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Work waiting for a person, not a score.
              </p>
            </div>
            <ShieldAlert className="size-4 text-subtle" aria-hidden />
          </CardHeader>
          <CardContent className="space-y-2">
            <QueueRow
              label="Identity documents"
              value={canKyc ? (kycCount ?? "—") : "No access"}
              href={canKyc ? "/admin/kyc" : null}
              note={canKyc ? "pending or needs review" : "requires kyc:read"}
            />
            <QueueRow
              label="Guarantors"
              value={guarantorCount ?? "—"}
              href="/admin/loans"
              note="invited or accepted, not verified"
            />
            <QueueRow
              label="Collateral"
              value={collateralCount ?? "—"}
              href="/admin/loans"
              note="submitted, pending verification or under review"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Eligibility checks</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">Assessments created in the last 30 days.</p>
            </div>
          </CardHeader>
          <CardContent>
            {!snapshot || Number(snapshot.assessments_30d) === 0 ? (
              <p className="rounded-lg bg-canvas px-3 py-4 text-center text-[0.75rem] text-muted">
                No eligibility assessments in the last 30 days.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-canvas p-2.5">
                    <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Assessed</p>
                    <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                      {Number(snapshot.assessments_30d)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-canvas p-2.5">
                    <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Eligible</p>
                    <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                      {Number(snapshot.eligible_30d)}
                    </p>
                  </div>
                </div>
                <p className="text-[0.6875rem] text-muted">
                  Most common binding constraint:{" "}
                  <span className="font-medium text-ink-900">
                    {snapshot.top_binding_constraint
                      ? (CONSTRAINT_LABELS[snapshot.top_binding_constraint] ??
                        snapshot.top_binding_constraint)
                      : "none recorded"}
                  </span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        This page does not approve, decline, score or rank anyone. Flags use the active risk policy
        as attention markers only; they never restrict an account. Figures are raw counts and amounts
        from the stored schedules, plans, assessments and review queues. Every lookup is
        permission-gated and read only.
      </p>
    </div>
  );
}

function SeverityBadge({ level }: { readonly level: "critical" | "warning" | null }) {
  if (!level) return null;
  return (
    <Badge variant={level === "critical" ? "danger" : "warning"}>{level}</Badge>
  );
}

function QueueRow({
  label,
  value,
  note,
  href,
}: {
  readonly label: string;
  readonly value: number | string;
  readonly note: string;
  readonly href: string | null;
}) {
  const content = (
    <>
      <div>
        <p className="text-[0.75rem] font-medium text-ink-900">{label}</p>
        <p className="mt-0.5 text-[0.625rem] text-subtle">{note}</p>
      </div>
      <span className="text-[0.875rem] font-semibold text-ink-900">{value}</span>
    </>
  );

  return href ? (
    <Link
      href={href}
      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5 transition-colors hover:border-line-strong"
    >
      {content}
    </Link>
  ) : (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
      {content}
    </div>
  );
}
