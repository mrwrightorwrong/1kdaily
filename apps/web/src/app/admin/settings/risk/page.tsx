import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, History, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  AdminAlert,
  AdminFlash,
  AdminPage,
  AdminPageHeader,
  AdminRestricted,
  AdminSection,
} from "@/components/admin/admin-ui";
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
    return <AdminRestricted permission="admin:read" />;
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
    <AdminPage>
      <Link
        href="/admin/settings"
        className="inline-flex w-fit items-center gap-1.5 text-[0.75rem] font-medium text-muted transition-colors hover:text-ink-900"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Settings
      </Link>

      <AdminPageHeader
        eyebrow="Configuration"
        title="Risk policy"
        description="Thresholds that mark records on the Risk screen. They are attention flags only — they never block, restrict or decline an account."
        icon={ShieldAlert}
        badges={
          <Badge variant={canWrite ? "warning" : "neutral"}>
            {canWrite ? "Super admin writes" : "Read only"}
          </Badge>
        }
      />

      {query.error ? <AdminAlert>{query.error}</AdminAlert> : null}
      {query.done === "risk_policy_published" ? (
        <AdminFlash>
          New risk policy published and audited. Flags on the Risk screen use it now.
        </AdminFlash>
      ) : null}
      {error ? <AdminAlert>Could not load risk policy: {error.message}</AdminAlert> : null}

      <AdminSection title="Active risk policy">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-warn-50 text-[#8a5a00]">
                <ShieldAlert className="size-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Current thresholds</CardTitle>
                <p className="text-[0.75rem] text-muted">
                  {active
                    ? `Version ${active.version} · published ${day(active.created_at)}`
                    : "No risk policy is active."}
                </p>
              </div>
            </div>
            {active?.is_active ? <Badge variant="success">Active</Badge> : null}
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
              <p className="text-[0.8125rem] text-muted">
                Publish a policy to show flags on the Risk screen.
              </p>
            )}
          </CardContent>
        </Card>
      </AdminSection>

      <AdminSection title="Publish a new version">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Risk thresholds</CardTitle>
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
              <div className="rounded-xl bg-canvas px-3 py-2 text-[0.6875rem] text-muted">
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
      </AdminSection>

      <AdminSection title="Risk policy history" description="Flags are computed from the active version; old versions remain for audit.">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-canvas text-muted ring-1 ring-line">
                <History className="size-4" aria-hidden />
              </span>
              <CardTitle>Published versions</CardTitle>
            </div>
            <Badge variant="neutral">{policies.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {policies.length === 0 ? (
              <p className="text-[0.8125rem] text-muted">No risk policies yet.</p>
            ) : (
              policies.map((policy) => (
                <div
                  key={policy.version}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[0.75rem] font-semibold text-ink-900">
                      {policy.version}
                    </span>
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
      </AdminSection>
    </AdminPage>
  );
}

function Flag({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="rounded-xl bg-canvas p-3">
      <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">{label}</p>
      <p className="mt-1 text-[0.75rem] font-semibold text-ink-900">{value}</p>
    </div>
  );
}
