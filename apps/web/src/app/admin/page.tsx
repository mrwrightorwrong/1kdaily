import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  HandCoins,
  LayoutDashboard,
  PiggyBank,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Money } from "@/components/finance/money";
import {
  AdminNote,
  AdminPage,
  AdminPageHeader,
  AdminStat,
  AdminStatGrid,
} from "@/components/admin/admin-ui";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getAdminAnalytics } from "@/server/admin/analytics";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Portfolio overview", robots: { index: false } };

const KPI_ICON: Record<string, LucideIcon> = {
  users: Users,
  kyc: ShieldCheck,
  savers: PiggyBank,
  savings: Wallet,
  loans: HandCoins,
  outstanding: Receipt,
  exceptions: AlertTriangle,
  fees: TrendingUp,
};

const KPI_TONE: Record<string, "brand" | "info" | "success" | "warning" | "danger"> = {
  users: "brand",
  kyc: "info",
  savers: "brand",
  savings: "success",
  loans: "brand",
  outstanding: "warning",
  exceptions: "danger",
  fees: "success",
};

function display(value: bigint | number | null, format: "count" | "money"): React.ReactNode {
  if (value === null) {
    return <span className="text-[1rem] text-subtle">Restricted</span>;
  }
  if (format === "money") {
    return <Money value={BigInt(value)} decimals={0} />;
  }
  return <span>{Number(value).toLocaleString("en-NG")}</span>;
}

export default async function AdminOverviewPage() {
  await requireUser();
  const permissions = await getPermissions();
  const canReadKyc = permissions.includes("kyc:read");

  let pendingIdentity = 0;
  if (canReadKyc) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.rpc("admin_identity_queue", { p_limit: 200 });
    pendingIdentity = (data ?? []).length;
  }

  const { kpis, queues, flow } = await getAdminAnalytics(permissions);
  const openQueues = queues.reduce((total, queue) => total + (queue.count ?? 0), 0);
  const maxFlow = flow.reduce(
    (max, day) =>
      max > day.disbursed && max > day.repaid ? max : day.disbursed > day.repaid ? day.disbursed : day.repaid,
    0n,
  );

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Operations"
        title="Portfolio overview"
        description="Operations, credit and finance health — every figure below comes from a live database query."
        icon={LayoutDashboard}
        badges={<Badge variant="success">Live queries</Badge>}
      />

      {canReadKyc ? (
        <Link
          href="/admin/kyc"
          className="group flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong hover:shadow-raised"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <ShieldCheck className="size-4" strokeWidth={1.9} aria-hidden />
            </span>
            <div>
              <p className="text-[0.875rem] font-semibold text-ink-900">Identity review queue</p>
              <p className="text-[0.6875rem] text-muted">
                {pendingIdentity === 0
                  ? "Nothing waiting for a decision."
                  : `${pendingIdentity} record${pendingIdentity === 1 ? "" : "s"} awaiting review.`}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[0.75rem] font-semibold text-brand-700">
            Open queue
            <ArrowRight
              className="size-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </span>
        </Link>
      ) : null}

      <AdminStatGrid>
        {kpis.map((kpi) => {
          const Icon = KPI_ICON[kpi.key] ?? TrendingUp;
          return (
            <AdminStat
              key={kpi.key}
              icon={Icon}
              label={kpi.label}
              value={display(kpi.value, kpi.format)}
              hint={`Source: ${kpi.source}`}
              tone={KPI_TONE[kpi.key] ?? "neutral"}
              href={kpi.href}
            />
          );
        })}
      </AdminStatGrid>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Operational queues</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Work waiting on a human decision. Restricted queues are not counted.
              </p>
            </div>
            <Badge variant={openQueues === 0 ? "success" : "warning"}>{openQueues} open</Badge>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-line">
              {queues.map((queue) => (
                <li key={queue.key}>
                  <Link
                    href={queue.href}
                    className="group -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-canvas"
                  >
                    <div>
                      <p className="text-[0.8125rem] font-medium text-ink-900">{queue.label}</p>
                      <p className="text-[0.6875rem] text-muted">{queue.detail}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-canvas px-2.5 py-1 text-[0.6875rem] font-semibold text-subtle ring-1 ring-line transition-colors group-hover:text-brand-700">
                      {queue.count === null ? "Restricted" : queue.count}
                      <ArrowRight
                        className="size-3 transition-transform group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Originations vs repayments</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Last 7 days, from ledger 1200 (loan receivable) entries.
              </p>
            </div>
            <Link
              href="/admin/finance"
              className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] font-semibold text-brand-700 hover:underline"
            >
              Finance
              <ArrowUpRight className="size-3" aria-hidden />
            </Link>
          </CardHeader>
          <CardContent>
            {maxFlow === 0n ? (
              <p className="py-12 text-center text-[0.8125rem] text-muted">
                No disbursements or repayments in the last seven days.
              </p>
            ) : (
              <div className="flex h-44 items-end gap-2">
                {flow.map((day) => (
                  <div key={day.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <div className="flex h-full w-full items-end justify-center gap-1">
                      <span
                        className={cn("w-1/3 rounded-t bg-brand-600")}
                        style={{
                          height: `${Math.max(2, Number((day.disbursed * 100n) / maxFlow))}%`,
                        }}
                        title={`Disbursed ₦${(Number(day.disbursed) / 100).toLocaleString("en-NG")}`}
                      />
                      <span
                        className={cn("w-1/3 rounded-t bg-gold-500")}
                        style={{
                          height: `${Math.max(2, Number((day.repaid * 100n) / maxFlow))}%`,
                        }}
                        title={`Repaid ₦${(Number(day.repaid) / 100).toLocaleString("en-NG")}`}
                      />
                    </div>
                    <span className="text-[0.5625rem] text-subtle">
                      {new Date(day.day).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center gap-4 text-[0.625rem] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-brand-600" /> Disbursed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-gold-500" /> Repaid
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <AdminNote icon={ShieldCheck}>
        Metrics are scoped to your permissions:{" "}
        {permissions.length === 0 ? "none granted" : permissions.join(", ")}. No sample figures are
        shown where data is unavailable.
      </AdminNote>
    </AdminPage>
  );
}
