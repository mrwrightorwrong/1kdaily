import type { Metadata } from "next";
import { Money } from "@/components/finance/money";
import { Badge, Button, Card, CardContent, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  decideWithdrawalAction,
  markWithdrawalPaidAction,
} from "@/server/actions/admin-withdrawals";

export const metadata: Metadata = { title: "Withdrawals", robots: { index: false } };

type Withdrawal = {
  id: string;
  reference: string;
  user_id: string;
  amount_kobo: string;
  status: string;
  requested_at: string;
  decision_reason: string | null;
  provider_reference: string | null;
  paid_at: string | null;
  savings_plans: { name: string } | null;
  user_bank_accounts: { bank_name: string; account_last4: string; account_name: string } | null;
};

const VARIANT: Record<string, "warning" | "success" | "danger" | "info" | "neutral"> = {
  requested: "warning",
  under_review: "warning",
  approved: "info",
  processing: "info",
  paid: "success",
  rejected: "danger",
  failed: "danger",
  cancelled: "neutral",
};

const DONE: Record<string, string> = {
  withdrawal_approve: "Withdrawal approved.",
  withdrawal_reject: "Withdrawal rejected.",
  withdrawal_paid: "Payout recorded and posted to the ledger.",
};

function day(value: string): string {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminWithdrawalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();
  const canApprove = permissions.includes("withdrawals:approve");
  const canView = canApprove || permissions.includes("finance:read");
  const query = await searchParams;

  if (!canView) {
    return (
      <div className="space-y-3">
        <h1 className="text-[1.5rem] font-semibold text-ink-900">Withdrawals</h1>
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            You need the finance:read or withdrawals:approve permission to view this queue.
          </CardContent>
        </Card>
      </div>
    );
  }

  const admin = createSupabaseAdminClient();
  const [{ data: withdrawalData }, { data: profileData }] = await Promise.all([
    admin
      .from("withdrawal_requests")
      .select(
        "id, reference, user_id, amount_kobo, status, requested_at, decision_reason, provider_reference, paid_at, savings_plans(name), user_bank_accounts(bank_name, account_last4, account_name)",
      )
      .order("requested_at", { ascending: false })
      .limit(60),
    admin.rpc("admin_list_users", { p_limit: 200 }),
  ]);

  const withdrawals = (withdrawalData ?? []) as unknown as Withdrawal[];
  const profiles = new Map(
    ((profileData ?? []) as Array<{ id: string; email: string | null; first_name: string; last_name: string }>).map(
      (row) => [row.id, row] as const,
    ),
  );

  const pending = withdrawals.filter((row) =>
    ["requested", "under_review"].includes(row.status),
  ).length;
  const approved = withdrawals.filter((row) => ["approved", "processing"].includes(row.status)).length;
  const paidTotal = withdrawals
    .filter((row) => row.status === "paid")
    .reduce((sum, row) => sum + BigInt(row.amount_kobo), 0n);

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Withdrawals</h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Approve or reject requests, then record the payout reference. The ledger is posted only
            when a payout is recorded.
          </p>
        </div>
        <Badge variant="neutral">Staff only</Badge>
      </div>

      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}
      {query.done ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          {DONE[query.done] ?? "Action completed."}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Awaiting decision</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{pending}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Approved, unpaid</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{approved}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Recent payouts</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">
            <Money value={paidTotal} decimals={0} />
          </p>
        </Card>
      </div>

      {withdrawals.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            No withdrawal requests yet.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {withdrawals.map((withdrawal) => {
            const profile = profiles.get(withdrawal.user_id);
            const customer =
              [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
              profile?.email ||
              "Customer";
            const account = withdrawal.user_bank_accounts;
            const decidable = ["requested", "under_review"].includes(withdrawal.status);
            const payable = ["approved", "processing"].includes(withdrawal.status);

            return (
              <li key={withdrawal.id}>
                <Card>
                  <CardContent className="space-y-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[0.9375rem] font-semibold text-ink-900">
                          <Money value={BigInt(withdrawal.amount_kobo)} decimals={0} />
                          <span className="ml-2 text-[0.75rem] font-medium text-muted">
                            {withdrawal.savings_plans?.name ?? "Savings plan"}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[0.625rem] text-subtle">
                          {withdrawal.reference} · {customer} · requested {day(withdrawal.requested_at)}
                        </p>
                        {account ? (
                          <p className="mt-0.5 text-[0.625rem] text-subtle">
                            {account.bank_name} · {account.account_name} · ••••{account.account_last4}
                          </p>
                        ) : null}
                      </div>
                      <Badge variant={VARIANT[withdrawal.status] ?? "neutral"}>
                        {withdrawal.status.replace(/_/g, " ")}
                      </Badge>
                    </div>

                    {withdrawal.decision_reason ? (
                      <p className="rounded-lg bg-canvas px-2.5 py-2 text-[0.6875rem] text-muted">
                        Decision: {withdrawal.decision_reason}
                      </p>
                    ) : null}
                    {withdrawal.provider_reference ? (
                      <p className="text-[0.6875rem] text-subtle">
                        Payout reference: {withdrawal.provider_reference}
                        {withdrawal.paid_at ? ` · ${day(withdrawal.paid_at)}` : ""}
                      </p>
                    ) : null}

                    {canApprove && decidable ? (
                      <form action={decideWithdrawalAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="withdrawal_id" value={withdrawal.id} />
                        <input
                          name="reason"
                          required
                          minLength={10}
                          placeholder="Reason (min 10 characters)"
                          className="h-9 min-w-[12rem] flex-1 rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
                        />
                        <Button type="submit" name="decision" value="approve" variant="primary" size="sm">
                          Approve
                        </Button>
                        <Button type="submit" name="decision" value="reject" variant="danger" size="sm">
                          Reject
                        </Button>
                      </form>
                    ) : null}

                    {canApprove && payable ? (
                      <form action={markWithdrawalPaidAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="withdrawal_id" value={withdrawal.id} />
                        <input
                          name="provider_reference"
                          required
                          placeholder="Transfer reference"
                          className="h-9 min-w-[12rem] flex-1 rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
                        />
                        <button className={cn(buttonVariants({ variant: "dark", size: "sm" }))}>
                          Mark paid
                        </button>
                      </form>
                    ) : null}

                    {canApprove && withdrawal.status === "paid" ? (
                      <p className="text-[0.625rem] text-subtle">
                        Payout posted to the ledger. Nothing else is required.
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Approval reserves the request; recording the payout debits the customer's savings liability
        and credits cash. Both actions are audited with the actor and reason.
      </p>
    </div>
  );
}
