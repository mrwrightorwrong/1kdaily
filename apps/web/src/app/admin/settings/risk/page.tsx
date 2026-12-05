import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { TextField } from "@/components/forms/primitives";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { publishRiskPolicyAction } from "@/server/actions/admin-settings";

export const metadata: Metadata = {
  title: "Risk policy",
  robots: { index: false, follow: false },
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
  is_active: boolean;
  created_at: string;
};

function day(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function nextVersion(versions: readonly string[], active: string | undefined): string {
  const now = new Date();
  const base = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const taken = new Set(versions);
  if (!taken.has(base) && active !== base) return base;
  for (const suffix of ["b", "c", "d", "e", "f"]) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-g`;
}

export default async function RiskPolicyPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();
  const canWrite = permissions.includes("config:write");
  const canView = canWrite || permissions.includes("admin:read");
  const query = await searchParams;

  if (!canView) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
          <Lock className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 className="mt-4 text-[1.25rem] font-semibold text-ink-900">Restricted</h1>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          Your account does not hold the <code className="text-[0.75rem]">admin:read</code>{" "}
          permission.
        </p>
        <Link href="/admin/settings" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-5")}>
          Back to settings
        </Link>
      </div>
    );
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("risk_policies")
    .select("version, config, is_active, created_at")
    .order("created_at", { ascending: false })
    .limit(20);

  const policies = (data ?? []) as unknown as RiskPolicy[];
  const active = policies.find((policy) => policy.is_active) ?? policies[0];
  const config = active?.config;
  const version = nextVersion(
    policies.map((policy) => policy.version),
    active?.version,
  );

  return (
    <div className="animate-rise space-y-4">
      <Link
        href="/admin/settings"
        className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-muted hover:text-ink-900"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Settings
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Risk policy</h1>
          <p className="mt-1 max-w-2xl text-[0.8125rem] text-muted">
            Thresholds that mark records on the Risk screen. They are attention flags only — they
            never block, restrict or decline an account.
          </p>
        </div>
        <Badge variant={canWrite ? "warning" : "neutral"}>
          {canWrite ? "Super admin writes" : "Read only"}
        </Badge>
      </div>

      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}
      {query.done === "risk_policy_published" ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          New risk policy published and audited. Flags on the Risk screen use it now.
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          Could not load risk policy: {error.message}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Active risk policy</CardTitle>
            <p className="mt-1 text-[0.75rem] text-muted">
              {active
                ? `Version ${active.version} · published ${day(active.created_at)}`
                : "No risk policy is active."}
            </p>
          </div>
          <ShieldAlert className="size-4 text-warn-600" aria-hidden />
        </CardHeader>
        <CardContent>
          {config ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Flag label="Overdue" value={`${config.overdueWarningDays}d warn · ${config.overdueCriticalDays}d critical`} />
              <Flag label="Savings shortfall" value={`${config.savingsShortfallWarningPercent}% warn · ${config.savingsShortfallCriticalPercent}% critical`} />
              <Flag label="KYC queue stale" value={`${config.kycStaleDays} days`} />
              <Flag label="Guarantor / collateral stale" value={`${config.guarantorStaleDays}d / ${config.collateralStaleDays}d`} />
            </div>
          ) : (
            <p className="text-[0.8125rem] text-muted">Publish a policy to show flags on the Risk screen.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Publish a new version</CardTitle>
            <p className="mt-1 text-[0.75rem] text-muted">
              Old versions stay immutable. Critical thresholds cannot be lower than warning
              thresholds.
            </p>
          </div>
          <ShieldCheck className="size-4 text-brand-700" aria-hidden />
        </CardHeader>
        <CardContent>
          <form action={publishRiskPolicyAction} className="space-y-4">
            <input type="hidden" name="version" value={version} />
            <div className="rounded-lg bg-canvas px-3 py-2 text-[0.6875rem] text-muted">
              New version: <span className="font-medium text-ink-900">{version}</span> · auto-generated
              from today’s date; existing versions are never edited
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="overdue_warning_days"
                label="Overdue warning (days)"
                type="number"
                min={1}
                max={365}
                required
                defaultValue={config ? String(config.overdueWarningDays) : "7"}
                disabled={!canWrite}
              />
              <TextField
                id="overdue_critical_days"
                label="Overdue critical (days)"
                type="number"
                min={1}
                max={365}
                required
                defaultValue={config ? String(config.overdueCriticalDays) : "30"}
                disabled={!canWrite}
              />
              <TextField
                id="savings_warning_percent"
                label="Savings shortfall warning (%)"
                type="number"
                min={1}
                max={100}
                step="0.1"
                required
                defaultValue={config ? String(config.savingsShortfallWarningPercent) : "10"}
                disabled={!canWrite}
              />
              <TextField
                id="savings_critical_percent"
                label="Savings shortfall critical (%)"
                type="number"
                min={1}
                max={100}
                step="0.1"
                required
                defaultValue={config ? String(config.savingsShortfallCriticalPercent) : "25"}
                disabled={!canWrite}
              />
              <TextField
                id="kyc_stale_days"
                label="KYC queue stale after (days)"
                type="number"
                min={1}
                max={90}
                required
                defaultValue={config ? String(config.kycStaleDays) : "7"}
                disabled={!canWrite}
              />
              <TextField
                id="guarantor_stale_days"
                label="Guarantor queue stale after (days)"
                type="number"
                min={1}
                max={90}
                required
                defaultValue={config ? String(config.guarantorStaleDays) : "7"}
                disabled={!canWrite}
              />
              <TextField
                id="collateral_stale_days"
                label="Collateral queue stale after (days)"
                type="number"
                min={1}
                max={90}
                required
                defaultValue={config ? String(config.collateralStaleDays) : "7"}
                disabled={!canWrite}
              />
            </div>

            <TextField
              id="reason"
              label="Reason for the change"
              required
              minLength={10}
              disabled={!canWrite}
              placeholder="Why are these thresholds changing?"
              hint="Saved in the audit log with your account and the before/after policy."
            />

            {canWrite ? (
              <Button type="submit" size="sm" variant="primary">
                Publish risk policy
              </Button>
            ) : (
              <p className="text-[0.6875rem] text-muted">
                Only an account with <code>config:write</code> can publish changes.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Risk policy history</CardTitle>
            <p className="mt-1 text-[0.75rem] text-muted">
              Flags are computed from the active version; old versions remain for audit.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {policies.length === 0 ? (
            <p className="text-[0.8125rem] text-muted">No risk policies yet.</p>
          ) : (
            policies.map((policy) => (
              <div
                key={policy.version}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[0.75rem] font-semibold text-ink-900">{policy.version}</span>
                  {policy.is_active ? <Badge variant="success">Active</Badge> : null}
                  <span className="text-[0.625rem] text-subtle">{day(policy.created_at)}</span>
                </div>
                <span className="text-[0.625rem] text-subtle">
                  {policy.config.overdueWarningDays}d/{policy.config.overdueCriticalDays}d overdue ·{" "}
                  {policy.config.savingsShortfallWarningPercent}%/
                  {policy.config.savingsShortfallCriticalPercent}% shortfall
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Flag({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="rounded-lg bg-canvas p-2.5">
      <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">{label}</p>
      <p className="mt-0.5 text-[0.75rem] font-semibold text-ink-900">{value}</p>
    </div>
  );
}
