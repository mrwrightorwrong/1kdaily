import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type Kpi = {
  readonly key: string;
  readonly label: string;
  readonly source: string;
  readonly href: string;
  readonly value: bigint | number | null;
  readonly format: "count" | "money";
};

export type Queue = {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly href: string;
  readonly count: number | null;
};

export type FlowDay = {
  readonly day: string;
  readonly disbursed: bigint;
  readonly repaid: bigint;
};

export type AdminAnalytics = {
  readonly kpis: Kpi[];
  readonly queues: Queue[];
  readonly flow: FlowDay[];
};

type Account = { readonly id: string; readonly code: string };
type Entry = {
  readonly account_id: string;
  readonly direction: string;
  readonly amount_kobo: string;
  readonly created_at: string;
  readonly ledger_transactions: { readonly kind: string; readonly occurred_at: string } | null;
};
type Schedule = { readonly total_kobo: string; readonly paid_kobo: string; readonly status: string };

const sum = (values: bigint[]): bigint => values.reduce((total, value) => total + value, 0n);

/**
 * Every value comes from a database query. A metric whose permission is absent
 * is returned as null — the UI shows "Restricted" rather than a zero that would
 * look like real data.
 */
export async function getAdminAnalytics(permissions: readonly string[]): Promise<AdminAnalytics> {
  const has = (permission: string) => permissions.includes(permission);
  const admin = createSupabaseAdminClient();

  const [
    profiles,
    identities,
    plans,
    balances,
    applications,
    schedules,
    exceptions,
    accounts,
    entries,
    withdrawals,
  ] = await Promise.all([
    has("users:read")
      ? admin.from("user_profiles").select("id", { count: "exact", head: true })
      : Promise.resolve({ count: null }),
    has("kyc:read")
      ? admin
          .from("identity_documents")
          .select("*", { count: "exact", head: true })
          .eq("status", "verified")
      : Promise.resolve({ count: null }),
    has("savings:read")
      ? admin.from("savings_plans").select("user_id").eq("status", "active").limit(10000)
      : Promise.resolve({ data: null }),
    has("savings:read")
      ? admin.from("ledger_entries").select("account_id, direction, amount_kobo").limit(20000)
      : Promise.resolve({ data: null }),
    has("loans:read")
      ? admin
          .from("loan_applications")
          .select("*", { count: "exact", head: true })
          .eq("status", "disbursed")
      : Promise.resolve({ count: null }),
    has("loans:read")
      ? admin.from("loan_repayment_schedules").select("total_kobo, paid_kobo, status").limit(20000)
      : Promise.resolve({ data: null }),
    has("finance:read")
      ? admin
          .from("reconciliation_exceptions")
          .select("*", { count: "exact", head: true })
          .is("resolved_at", null)
      : Promise.resolve({ count: null }),
    has("finance:read") || has("loans:read")
      ? admin.from("financial_accounts").select("id, code").limit(500)
      : Promise.resolve({ data: null }),
    has("finance:read") || has("loans:read")
      ? admin
          .from("ledger_entries")
          .select(
            "account_id, direction, amount_kobo, created_at, ledger_transactions!inner(kind, occurred_at)",
          )
          .limit(20000)
      : Promise.resolve({ data: null }),
    has("withdrawals:approve") || has("finance:read")
      ? admin
          .from("withdrawal_requests")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending")
      : Promise.resolve({ count: null }),
  ]);

  const accountCodes = new Map(
    ((accounts.data ?? []) as Account[]).map((account) => [account.id, account.code] as const),
  );
  const balanceEntries = (balances.data ?? []) as Array<{
    account_id: string;
    direction: string;
    amount_kobo: string;
  }>;
  const ledgerEntries = (entries.data ?? []) as unknown as Entry[];

  const eligibleSavings = sum(
    balanceEntries
      .filter(
        (entry) =>
          entry.direction === "credit" && (accountCodes.get(entry.account_id) ?? "").startsWith("2200-"),
      )
      .map((entry) => BigInt(entry.amount_kobo)),
  );
  const feeIncome = sum(
    ledgerEntries
      .filter(
        (entry) => entry.direction === "credit" && accountCodes.get(entry.account_id) === "4010",
      )
      .map((entry) => BigInt(entry.amount_kobo)),
  );

  const scheduleRows = (schedules.data ?? []) as Schedule[];
  const outstanding = sum(
    scheduleRows
      .filter((row) => row.status !== "paid")
      .map((row) => BigInt(row.total_kobo) - BigInt(row.paid_kobo)),
  );

  const pendingLoans = has("loans:read")
    ? await admin
        .from("loan_applications")
        .select("*", { count: "exact", head: true })
        .in("status", ["submitted", "under_review"])
    : { count: null };
  const pendingKyc = has("kyc:read")
    ? await admin
        .from("identity_documents")
        .select("*", { count: "exact", head: true })
        .in("status", ["pending", "needs_review"])
    : { count: null };

  const cutoff = Date.now() - 7 * 86_400_000;
  const flowMap = new Map<string, FlowDay>();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
    flowMap.set(date, { day: date, disbursed: 0n, repaid: 0n });
  }
  for (const entry of ledgerEntries) {
    const transaction = entry.ledger_transactions;
    if (!transaction || accountCodes.get(entry.account_id) !== "1200") continue;
    const occurred = Date.parse(transaction.occurred_at);
    if (Number.isNaN(occurred) || occurred < cutoff) continue;
    const key = transaction.occurred_at.slice(0, 10);
    const day = flowMap.get(key);
    if (!day) continue;
    if (transaction.kind === "disbursement" && entry.direction === "debit") {
      flowMap.set(key, { ...day, disbursed: day.disbursed + BigInt(entry.amount_kobo) });
    }
    if (transaction.kind === "repayment" && entry.direction === "credit") {
      flowMap.set(key, { ...day, repaid: day.repaid + BigInt(entry.amount_kobo) });
    }
  }

  const kpis: Kpi[] = [
    { key: "users", label: "Registered users", source: "user_profiles", href: "/admin/users", value: profiles.count, format: "count" },
    { key: "kyc", label: "Verified identities", source: "identity_documents", href: "/admin/kyc", value: identities.count, format: "count" },
    {
      key: "savers",
      label: "Active savers",
      source: "savings_plans",
      href: "/admin/savings",
      value: plans.data ? new Set((plans.data as Array<{ user_id: string }>).map((p) => p.user_id)).size : null,
      format: "count",
    },
    { key: "savings", label: "Confirmed savings", source: "ledger 2200-*", href: "/admin/savings", value: has("savings:read") ? eligibleSavings : null, format: "money" },
    { key: "loans", label: "Active loans", source: "loan_applications", href: "/admin/loans", value: applications.count, format: "count" },
    { key: "outstanding", label: "Outstanding loans", source: "repayment schedule", href: "/admin/loans", value: has("loans:read") ? outstanding : null, format: "money" },
    { key: "exceptions", label: "Recon. exceptions", source: "reconciliation", href: "/admin/finance", value: exceptions.count, format: "count" },
    { key: "fees", label: "Fee income", source: "ledger 4010", href: "/admin/finance", value: has("finance:read") ? feeIncome : null, format: "money" },
  ];

  const queues: Queue[] = [
    { key: "withdrawals", label: "Withdrawal requests", detail: "Awaiting finance approval", href: "/admin/finance", count: withdrawals.count },
    { key: "loans", label: "Loan applications", detail: "Awaiting credit review", href: "/admin/loans", count: pendingLoans.count },
    { key: "kyc", label: "KYC backlog", detail: "Pending or needs review", href: "/admin/kyc", count: pendingKyc.count },
    { key: "recon", label: "Reconciliation exceptions", detail: "Awaiting investigation", href: "/admin/finance", count: exceptions.count },
  ];

  return { kpis, queues, flow: Array.from(flowMap.values()) };
}
