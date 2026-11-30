import "server-only";
import { createSupabaseServerClient } from "@/server/supabase/server";

export type GrowthPoint = {
  readonly day: string;
  readonly kobo: string;
};

export type ActivityItem = {
  readonly id: string;
  readonly kind: "contribution" | "repayment" | "withdrawal";
  readonly label: string;
  readonly reference: string;
  readonly amountKobo: string;
  readonly status: string;
  readonly at: string;
  readonly href: string;
};

/**
 * Dashboard cards read only confirmed records. Nothing here invents a balance:
 * if a customer has no verified activity, the cards say so plainly.
 */
export async function getDashboardActivity(userId: string): Promise<{
  growth: GrowthPoint[];
  activity: ActivityItem[];
}> {
  const supabase = await createSupabaseServerClient();

  const [{ data: contributions }, { data: repayments }, { data: withdrawals }] = await Promise.all([
    supabase
      .from("savings_contributions")
      .select("id, reference, amount_kobo, status, confirmed_at")
      .eq("user_id", userId)
      .eq("status", "confirmed")
      .order("confirmed_at", { ascending: true })
      .limit(300),
    supabase
      .from("loan_repayments")
      .select("id, amount_kobo, paid_at, provider_reference")
      .eq("user_id", userId)
      .order("paid_at", { ascending: false })
      .limit(10),
    supabase
      .from("withdrawal_requests")
      .select("id, reference, amount_kobo, status, paid_at, requested_at")
      .eq("user_id", userId)
      .not("paid_at", "is", null)
      .order("paid_at", { ascending: false })
      .limit(10),
  ]);

  const byDay = new Map<string, bigint>();
  for (const row of (contributions ?? []) as Array<{
    amount_kobo: string;
    status: string;
    confirmed_at: string | null;
  }>) {
    if (!row.confirmed_at) continue;
    const day = row.confirmed_at.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0n) + BigInt(row.amount_kobo));
  }

  const growth: GrowthPoint[] = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, kobo]) => ({ day, kobo: kobo.toString() }));

  const activity: ActivityItem[] = [];

  for (const row of (contributions ?? []) as Array<{
    id: string;
    reference: string;
    amount_kobo: string;
    status: string;
    confirmed_at: string | null;
  }>) {
    if (!row.confirmed_at) continue;
    activity.push({
      id: row.id,
      kind: "contribution",
      label: "Savings contribution",
      reference: row.reference,
      amountKobo: row.amount_kobo,
      status: row.status,
      at: row.confirmed_at,
      href: "/app/transactions",
    });
  }

  for (const row of (repayments ?? []) as Array<{
    id: string;
    amount_kobo: string;
    paid_at: string;
    provider_reference: string;
  }>) {
    activity.push({
      id: row.id,
      kind: "repayment",
      label: "Loan repayment",
      reference: row.provider_reference.slice(-10),
      amountKobo: row.amount_kobo,
      status: "confirmed",
      at: row.paid_at,
      href: "/app/repayments",
    });
  }

  for (const row of (withdrawals ?? []) as Array<{
    id: string;
    reference: string;
    amount_kobo: string;
    status: string;
    paid_at: string | null;
  }>) {
    if (!row.paid_at) continue;
    activity.push({
      id: row.id,
      kind: "withdrawal",
      label: "Withdrawal",
      reference: row.reference,
      amountKobo: row.amount_kobo,
      status: row.status,
      at: row.paid_at,
      href: "/app/withdrawals",
    });
  }

  activity.sort((a, b) => b.at.localeCompare(a.at));

  return { growth, activity: activity.slice(0, 5) };
}
