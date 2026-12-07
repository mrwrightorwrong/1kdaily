import type { Metadata } from "next";
import Link from "next/link";
import { History, Settings2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Money } from "@/components/finance/money";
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
import { publishEligibilityPolicyAction } from "@/server/actions/admin-settings";

export const metadata: Metadata = {
  title: "Settings",
  robots: { index: false, follow: false },
};

type PolicyConfig = {
  maxMultiplier: number;
  minSavingsKobo: number;
  minTenureDays: number;
  minConsistencyPercent: number;
  maxDtiPercent: number;
  maxTenorMonths: number;
  maxLoanKobo: number;
};

type PolicyRow = {
  version: string;
  config: PolicyConfig;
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

function nairaInput(kobo: number): string {
  return (kobo / 100).toFixed(2);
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

export default async function AdminSettingsPage({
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
    .from("eligibility_policies")
    .select("version, config, is_active, created_at")
    .order("created_at", { ascending: false })
    .limit(20);

  const policies = (data ?? []) as unknown as PolicyRow[];
  const active = policies.find((policy) => policy.is_active) ?? policies[0];
  const config = active?.config;
  const version = nextVersion(
    policies.map((policy) => policy.version),
    active?.version,
  );

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Versioned eligibility policy. Publishing creates a new version so every past assessment keeps the exact rules it was decided with."
        icon={Settings2}
        badges={
          <Badge variant={canWrite ? "warning" : "neutral"}>
            {canWrite ? "Super admin writes" : "Read only"}
          </Badge>
        }
      />

      {query.error ? <AdminAlert>{query.error}</AdminAlert> : null}
      {query.done === "policy_published" ? (
        <AdminFlash>New policy version published and audited.</AdminFlash>
      ) : null}
      {error ? <AdminAlert>Could not load settings: {error.message}</AdminAlert> : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <ShieldCheck className="size-4" strokeWidth={1.9} aria-hidden />
            </span>
            <div>
              <p className="text-[0.875rem] font-semibold text-ink-900">Risk policy</p>
              <p className="mt-0.5 text-[0.6875rem] text-muted">
                Flag-only thresholds for overdue instalments, savings shortfall and review queues.
              </p>
            </div>
          </div>
          <Link
            href="/admin/settings/risk"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            Open risk policy
          </Link>
        </CardContent>
      </Card>

      <AdminSection title="Active eligibility policy">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-canvas text-muted ring-1 ring-line">
                <SlidersHorizontal className="size-4" aria-hidden />
              </span>
              <div>
                <CardTitle>Current rules</CardTitle>
                <p className="text-[0.75rem] text-muted">
                  {active
                    ? `Version ${active.version} · published ${day(active.created_at)}`
                    : "No policy is active."}
                </p>
              </div>
            </div>
            {active?.is_active ? <Badge variant="success">Active</Badge> : null}
          </CardHeader>
          <CardContent>
            {config ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Multiplier</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    {Number(config.maxMultiplier)}× savings
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Minimum savings</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    <Money value={BigInt(config.minSavingsKobo)} decimals={0} />
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Maximum loan</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    <Money value={BigInt(config.maxLoanKobo)} decimals={0} />
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Maximum DTI</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    {Number(config.maxDtiPercent)}%
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Min tenure</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    {Number(config.minTenureDays)} days
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Consistency</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    {Number(config.minConsistencyPercent)}%
                  </p>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Max tenor</p>
                  <p className="mt-1 text-[0.9375rem] font-semibold text-ink-900">
                    {Number(config.maxTenorMonths)} months
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[0.8125rem] text-muted">
                Publish a policy to enable eligibility checks.
              </p>
            )}
          </CardContent>
        </Card>
      </AdminSection>

      <AdminSection title="Publish a new version">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Eligibility rules</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Old versions stay immutable. Product prices, fees and tenors are under{" "}
                <Link href="/admin/products" className="font-medium text-brand-700 hover:underline">
                  Products
                </Link>
                .
              </p>
            </div>
            <ShieldCheck className="size-4 text-brand-700" aria-hidden />
          </CardHeader>
          <CardContent>
            <form action={publishEligibilityPolicyAction} className="space-y-4">
              <input type="hidden" name="version" value={version} />
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas px-3 py-2 text-[0.6875rem] text-muted">
                <span className="font-medium text-ink-900">New version: {version}</span>
                <span>· auto-generated from today’s date; existing versions are never edited</span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  id="max_multiplier"
                  label="Savings multiplier"
                  type="number"
                  min={1}
                  max={10}
                  step="0.1"
                  required
                  defaultValue={config ? String(config.maxMultiplier) : "3"}
                  disabled={!canWrite}
                  hint="Maximum multiple of eligible savings that can be borrowed."
                />
                <TextField
                  id="min_savings"
                  label="Minimum eligible savings (NGN)"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  defaultValue={config ? nairaInput(Number(config.minSavingsKobo)) : "100000.00"}
                  disabled={!canWrite}
                />
                <TextField
                  id="max_loan"
                  label="Maximum loan (NGN)"
                  type="number"
                  min={100}
                  step="0.01"
                  required
                  defaultValue={config ? nairaInput(Number(config.maxLoanKobo)) : "500000.00"}
                  disabled={!canWrite}
                />
                <TextField
                  id="min_tenure_days"
                  label="Minimum savings tenure (days)"
                  type="number"
                  min={1}
                  max={365}
                  required
                  defaultValue={config ? String(config.minTenureDays) : "30"}
                  disabled={!canWrite}
                />
                <TextField
                  id="min_consistency_percent"
                  label="Minimum contribution consistency (%)"
                  type="number"
                  min={0}
                  max={100}
                  required
                  defaultValue={config ? String(config.minConsistencyPercent) : "60"}
                  disabled={!canWrite}
                />
                <TextField
                  id="max_dti_percent"
                  label="Maximum debt-to-income (%)"
                  type="number"
                  min={1}
                  max={100}
                  required
                  defaultValue={config ? String(config.maxDtiPercent) : "33"}
                  disabled={!canWrite}
                />
                <TextField
                  id="max_tenor_months"
                  label="Maximum tenor (months)"
                  type="number"
                  min={1}
                  max={60}
                  required
                  defaultValue={config ? String(config.maxTenorMonths) : "6"}
                  disabled={!canWrite}
                />
              </div>

              <TextField
                id="reason"
                label="Reason for the change"
                required
                minLength={10}
                disabled={!canWrite}
                placeholder="Why is this policy changing?"
                hint="Saved in the audit log with your account and the before/after policy."
              />

              {canWrite ? (
                <Button type="submit" size="sm" variant="primary">
                  Publish new version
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

      <AdminSection title="Policy history" description="Assessments store their version, so these rows are never rewritten.">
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
              <p className="text-[0.8125rem] text-muted">No policies yet.</p>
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
                    {Number(policy.config.maxMultiplier)}× · max{" "}
                    <Money value={BigInt(policy.config.maxLoanKobo)} decimals={0} /> · DTI{" "}
                    {Number(policy.config.maxDtiPercent)}% ·{" "}
                    {Number(policy.config.maxTenorMonths)} months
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
