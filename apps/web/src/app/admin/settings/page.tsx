import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Settings2, ShieldCheck } from "lucide-react";
import { Money } from "@/components/finance/money";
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
        <Link href="/admin" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-5")}>
          Back to console
        </Link>
      </div>
    );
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
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Settings</h1>
          <p className="mt-1 max-w-2xl text-[0.8125rem] text-muted">
            Versioned eligibility policy. Publishing creates a new version so every past assessment
            keeps the exact rules it was decided with.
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
      {query.done === "policy_published" ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          New policy version published and audited.
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          Could not load settings: {error.message}
        </div>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <p className="text-[0.875rem] font-semibold text-ink-900">Risk policy</p>
            <p className="mt-0.5 text-[0.6875rem] text-muted">
              Flag-only thresholds for overdue installments, savings shortfall and review queues.
            </p>
          </div>
          <Link
            href="/admin/settings/risk"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            Open risk policy
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Active eligibility policy</CardTitle>
            <p className="mt-1 text-[0.75rem] text-muted">
              {active
                ? `Version ${active.version} · published ${day(active.created_at)}`
                : "No policy is active."}
            </p>
          </div>
          <Settings2 className="size-4 text-subtle" aria-hidden />
        </CardHeader>
        <CardContent>
          {config ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-canvas p-2.5">
                <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Multiplier</p>
                <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                  {Number(config.maxMultiplier)}× savings
                </p>
              </div>
              <div className="rounded-lg bg-canvas p-2.5">
                <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Minimum savings</p>
                <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                  <Money value={BigInt(config.minSavingsKobo)} decimals={0} />
                </p>
              </div>
              <div className="rounded-lg bg-canvas p-2.5">
                <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Maximum loan</p>
                <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                  <Money value={BigInt(config.maxLoanKobo)} decimals={0} />
                </p>
              </div>
              <div className="rounded-lg bg-canvas p-2.5">
                <p className="text-[0.5625rem] uppercase tracking-[0.08em] text-subtle">Maximum DTI</p>
                <p className="mt-0.5 text-[0.875rem] font-semibold text-ink-900">
                  {Number(config.maxDtiPercent)}%
                </p>
              </div>
            </div>
          ) : (
            <p className="text-[0.8125rem] text-muted">Publish a policy to enable eligibility checks.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Publish a new version</CardTitle>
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
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-[0.6875rem] text-muted">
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

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Policy history</CardTitle>
            <p className="mt-1 text-[0.75rem] text-muted">
              Assessments store their policy version, so these rows are never rewritten.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {policies.length === 0 ? (
            <p className="text-[0.8125rem] text-muted">No policies yet.</p>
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
                  {Number(policy.config.maxMultiplier)}× · max{" "}
                  <Money value={BigInt(policy.config.maxLoanKobo)} decimals={0} /> · DTI{" "}
                  {Number(policy.config.maxDtiPercent)}% · {Number(policy.config.maxTenorMonths)} months
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
