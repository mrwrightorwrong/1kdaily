import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Lock, PiggyBank, Search } from "lucide-react";
import { Money } from "@/components/finance/money";
import { Badge, Button, Card, CardContent, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = {
  title: "Savings oversight",
  robots: { index: false, follow: false },
};

type PlanRow = {
  readonly plan_id: string;
  readonly user_id: string;
  readonly email: string | null;
  readonly first_name: string;
  readonly last_name: string;
  readonly plan_name: string;
  readonly product_name: string;
  readonly daily_kobo: string;
  readonly duration_days: number;
  readonly start_date: string;
  readonly end_date: string;
  readonly status: string;
  readonly paid_days: number;
  readonly paid_kobo: string;
  readonly due_kobo: string;
  readonly missed_days: number;
  readonly grace_days: number;
  readonly next_due: string | null;
  readonly last_paid_at: string | null;
};

type Totals = {
  plans: string;
  active_plans: string;
  completed_plans: string;
  cancelled_plans: string;
  paid_kobo: string;
  due_kobo: string;
  missed_days: string;
  grace_days: string;
  behind_plans: string;
};

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  active: "success",
  paused: "warning",
  suspended: "warning",
  completed: "info",
  cancelled: "neutral",
  draft: "neutral",
  pending_activation: "info",
};

function day(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminSavingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; attention?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();

  if (!permissions.includes("savings:read")) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
          <Lock className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 className="mt-4 text-[1.25rem] font-semibold text-ink-900">Restricted</h1>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          Your account does not hold the <code className="text-[0.75rem]">savings:read</code>{" "}
          permission. Ask a platform administrator to grant it through a role if you need access.
        </p>
        <Link href="/admin" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-5")}>
          Back to console
        </Link>
      </div>
    );
  }

  const query = await searchParams;
  const search = query.q?.trim() ?? "";
  const status = query.status?.trim() ?? "";
  const attention = query.attention === "1";

  const supabase = await createSupabaseServerClient();
  const [{ data, error }, { data: totalData, error: totalError }] = await Promise.all([
    supabase.rpc("admin_savings_overview", {
      p_search: search || null,
      p_status: status || null,
      p_attention: attention,
      p_limit: 100,
    }),
    supabase.rpc("admin_savings_totals"),
  ]);

  const plans = (data ?? []) as PlanRow[];
  const totals = ((totalData ?? []) as Totals[])[0] ?? null;
  const attentionDays = totals ? Number(totals.missed_days) + Number(totals.grace_days) : 0;
  const behindPlans = totals ? Number(totals.behind_plans) : 0;

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">
            Savings oversight
          </h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Every plan, with the amount paid against the amount due so far. Figures come from the
            stored plan days; nothing is estimated.
          </p>
        </div>
        <Badge variant="neutral">Read only</Badge>
      </div>

      {error || totalError ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          Could not load savings: {error?.message ?? totalError?.message}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Active plans</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {totals ? Number(totals.active_plans) : "—"}
            <span className="ml-1.5 text-[0.75rem] font-medium text-subtle">
              of {totals ? Number(totals.plans) : "—"}
            </span>
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Paid to date</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {totals ? <Money value={BigInt(totals.paid_kobo)} decimals={0} /> : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Scheduled to date</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            {totals ? <Money value={BigInt(totals.due_kobo)} decimals={0} /> : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Needs attention</p>
          <p className="mt-1 flex flex-wrap items-baseline gap-1.5 text-[1.375rem] font-semibold text-ink-900">
            {totals ? behindPlans : "—"}
            <span className="text-[0.75rem] font-medium text-subtle">plans behind</span>
          </p>
          <p className="mt-0.5 text-[0.625rem] text-subtle">
            {totals ? `${attentionDays} missed / grace days` : ""}
          </p>
        </Card>
      </div>

      <Card>
        <CardContent className="p-3">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="min-w-[14rem] flex-1">
              <span className="text-[0.625rem] font-medium text-muted">Search</span>
              <span className="mt-1 flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5">
                <Search className="size-3.5 text-subtle" aria-hidden />
                <input
                  name="q"
                  defaultValue={search}
                  placeholder="Plan, goal, customer name or email"
                  className="h-9 w-full bg-transparent text-[0.75rem] outline-none"
                />
              </span>
            </label>
            <label>
              <span className="text-[0.625rem] font-medium text-muted">Status</span>
              <select
                name="status"
                defaultValue={status}
                className="mt-1 block h-9 rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
              >
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label className="flex h-9 items-center gap-1.5 text-[0.75rem] text-muted">
              <input
                type="checkbox"
                name="attention"
                value="1"
                defaultChecked={attention}
                className="size-3.5 rounded border-line"
              />
              Needs attention
            </label>
            <Button type="submit" size="sm" variant="secondary">
              Filter
            </Button>
            {search || status || attention ? (
              <Link href="/admin/savings" className="text-[0.75rem] font-medium text-muted hover:text-ink-900">
                Clear
              </Link>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {plans.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            {search || status || attention
              ? "No plans match that filter."
              : "No savings plans have been created yet."}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {plans.map((plan) => {
            const paid = BigInt(plan.paid_kobo);
            const due = BigInt(plan.due_kobo);
            const percent = due > 0n ? Number((paid * 100n) / due) : 0;
            const customer =
              [plan.first_name, plan.last_name].filter(Boolean).join(" ") || "Unnamed customer";
            const shortfall = due > paid ? due - paid : 0n;
            const live = ["active", "paused", "suspended"].includes(plan.status);
            const struggling = live && (plan.missed_days > 0 || plan.grace_days > 0);

            return (
              <li key={plan.plan_id}>
                <Card>
                  <CardContent className="space-y-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-semibold text-ink-900">
                          {plan.plan_name}
                          <Badge variant={STATUS_VARIANT[plan.status] ?? "neutral"}>{plan.status}</Badge>
                          {struggling ? (
                            <Badge variant="warning">
                              <AlertTriangle className="mr-1 size-3" aria-hidden />
                              {plan.missed_days} missed · {plan.grace_days} grace
                            </Badge>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-muted">
                          {customer}
                          {plan.email ? (
                            <>
                              {" · "}
                              <Link
                                href={`/admin/users?q=${encodeURIComponent(plan.email)}`}
                                className="hover:text-ink-900 hover:underline"
                              >
                                {plan.email}
                              </Link>
                            </>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[0.625rem] text-subtle">
                          {plan.product_name} · <Money value={BigInt(plan.daily_kobo)} decimals={0} />/day ·{" "}
                          {plan.duration_days} days · {day(plan.start_date)} to {day(plan.end_date)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[0.8125rem] font-semibold text-ink-900">
                          <Money value={paid} decimals={0} />
                          {plan.status === "completed" ? (
                            <span className="text-[0.6875rem] font-medium text-subtle"> paid</span>
                          ) : (
                            <>
                              <span className="text-[0.6875rem] font-medium text-subtle"> of </span>
                              <Money value={due} decimals={0} />
                            </>
                          )}
                        </p>
                        <p className="mt-0.5 text-[0.625rem] text-subtle">
                          {live && shortfall > 0n ? (
                            <>
                              <Money value={shortfall} decimals={0} /> behind
                            </>
                          ) : plan.status === "cancelled" ? (
                            "Cancelled — shown for history"
                          ) : plan.status === "completed" ? (
                            shortfall > 0n ? (
                              <>
                                <Money value={shortfall} decimals={0} /> short at completion
                              </>
                            ) : (
                              "Completed fully paid"
                            )
                          ) : due > 0n ? (
                            "Fully paid to date"
                          ) : (
                            "Nothing due yet"
                          )}
                        </p>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[0.625rem] text-subtle">
                        <span>
                          {plan.paid_days} of {plan.duration_days} days paid
                        </span>
                        <span>{due > 0n ? `${Math.min(100, percent)}%` : "—"}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line">
                        <div
                          className="h-full rounded-full bg-brand-600"
                          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.625rem] text-subtle">
                      <span>Last paid activity: {day(plan.last_paid_at)}</span>
                      <span>Next due: {day(plan.next_due)}</span>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-line bg-surface p-3.5">
        <PiggyBank className="mt-0.5 size-4 shrink-0 text-brand-700" strokeWidth={1.9} aria-hidden />
        <p className="text-[0.625rem] leading-relaxed text-subtle">
          Showing up to 100 plans. “Scheduled to date” includes plan days on or before today, whatever
          their status, so missed days remain visible. “Needs attention” only counts live plans. This
          screen changes nothing; use the customer’s own plan page or the withdrawal queue for actions.
        </p>
      </div>
    </div>
  );
}
