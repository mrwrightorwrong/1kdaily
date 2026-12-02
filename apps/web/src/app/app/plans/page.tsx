import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Sparkles } from "lucide-react";
import { todayBusinessDate } from "@1kdaily/core";
import { PlanCard, ProductCard } from "@/components/savings/ui";
import { Badge, Card, SectionHeading, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { requireProfile } from "@/server/auth/session";
import { getPlans, getProducts, refreshPlanDays, splitPlans } from "@/server/savings/plans";
import { removeUnusedPlanAction } from "@/server/actions/savings";

export const metadata: Metadata = { title: "Savings plans" };

export default async function SavingsPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ removed?: string; error?: string }>;
}) {
  await requireProfile();
  await refreshPlanDays();
  const query = await searchParams;

  const today = todayBusinessDate();
  const [products, plans] = await Promise.all([getProducts(), getPlans(today)]);
  const { current } = splitPlans(plans);

  return (
    <div className="animate-rise space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">
            Savings plans
          </h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Pick a daily amount and a duration. Rules are shown before you activate anything.
          </p>
        </div>
        <Link
          href="/app/plans/new?product=custom"
          className={cn(buttonVariants({ variant: "primary", size: "sm" }))}
        >
          <Plus className="size-3.5" aria-hidden />
          Custom plan
        </Link>
      </div>

      {query.removed ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          Unused plan removed. Its schedule is kept in your history and no payments were affected.
        </div>
      ) : null}
      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}

      {current.length > 0 ? (
        <section aria-labelledby="current-plans">
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 id="current-plans" className="text-[0.9375rem] font-semibold text-ink-900">
              Your plans
            </h2>
            <Badge variant="neutral">
              {current.length} active · max 3
            </Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {current.map((entry) => (
              <div key={entry.plan.id} className="flex flex-col">
                <PlanCard
                  planId={entry.plan.id}
                  name={entry.plan.name}
                  dailyAmountKobo={BigInt(entry.plan.daily_amount_kobo)}
                  durationDays={entry.plan.duration_days}
                  status={entry.plan.status}
                  progress={entry.progress}
                  createdAt={entry.plan.created_at}
                  nextDueLabel={
                    entry.progress.nextDueDate
                      ? entry.progress.nextDueDate.slice(8, 10)
                      : null
                  }
                />
                {entry.progress.paidDays === 0 &&
                ["active", "paused", "pending_activation"].includes(entry.plan.status) ? (
                  <details className="mt-2 rounded-xl border border-line bg-surface px-3 py-2">
                    <summary className="cursor-pointer text-[0.6875rem] font-medium text-danger-700">
                      Remove unused plan
                    </summary>
                    <p className="mt-1.5 text-[0.625rem] leading-relaxed text-muted">
                      No payments have been made on this plan. Removing stops its schedule and frees
                      an active slot; nothing is refunded because nothing was paid.
                    </p>
                    <form action={removeUnusedPlanAction} className="mt-2">
                      <input type="hidden" name="plan_id" value={entry.plan.id} />
                      <button
                        type="submit"
                        className={cn(buttonVariants({ variant: "danger", size: "sm" }))}
                      >
                        Remove plan
                      </button>
                    </form>
                  </details>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <Card className="flex items-start gap-3 p-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Sparkles className="size-4" strokeWidth={1.9} aria-hidden />
          </span>
          <div>
            <p className="text-[0.875rem] font-semibold text-ink-900">No active plan yet</p>
            <p className="mt-1 text-[0.75rem] leading-relaxed text-muted">
              Choose one of the plans below, or build a custom amount. You will see the total, end
              date, grace rule and withdrawal terms before confirming.
            </p>
          </div>
        </Card>
      )}

      <section aria-labelledby="catalogue">
        <SectionHeading
          eyebrow="Catalogue"
          title="Choose a pace you can keep"
          description="Daily amounts and durations are administered centrally. A plan can be paused or cancelled; its schedule and history are kept either way."
          action={<Badge variant="neutral">Configured by 1kDaily</Badge>}
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <p className="text-[0.6875rem] leading-relaxed text-subtle">
        Only verified contributions move a plan forward. A plan with no payments can be removed;
        a plan with history is cancelled instead, so its record stays auditable.
      </p>
    </div>
  );
}
