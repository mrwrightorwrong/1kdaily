import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Search, ShieldAlert, UserCheck } from "lucide-react";
import { Badge, Button, Card, CardContent, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { setUserStatusAction } from "@/server/actions/admin-users";

export const metadata: Metadata = {
  title: "Customers",
  robots: { index: false, follow: false },
};

type DirectoryRow = {
  readonly id: string;
  readonly email: string | null;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone: string | null;
  readonly status: "active" | "restricted" | "suspended" | "closed";
  readonly onboarding_step: string;
  readonly created_at: string;
  readonly last_sign_in_at: string | null;
};

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  active: "success",
  restricted: "warning",
  suspended: "danger",
  closed: "neutral",
};

const DONE: Record<string, string> = {
  status_active: "Account reinstated. Sign-in is allowed again.",
  status_suspended: "Account suspended. New sign-ins are blocked.",
  status_closed: "Account closed. New sign-ins are blocked.",
  status_restricted: "Account restricted.",
};

function day(value: string | null): string {
  if (!value) return "Never";
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; error?: string; done?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();
  const query = await searchParams;

  if (!permissions.includes("users:read")) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
          <Lock className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 className="mt-4 text-[1.25rem] font-semibold text-ink-900">Restricted</h1>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          Your account does not hold the <code className="text-[0.75rem]">users:read</code>{" "}
          permission. Ask a platform administrator to grant it through a role if you need access.
        </p>
        <Link href="/admin" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-5")}>
          Back to console
        </Link>
      </div>
    );
  }

  const canManage = permissions.includes("users:manage");
  const search = query.q?.trim() ?? "";
  const status = query.status?.trim() ?? "";

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_users", {
    p_search: search || null,
    p_status: status || null,
    p_limit: 100,
  });

  const customers = (data ?? []) as DirectoryRow[];
  const active = customers.filter((row) => row.status === "active").length;
  const blocked = customers.filter((row) => ["suspended", "closed"].includes(row.status)).length;

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Customers</h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Find an account, check its status and restrict access when needed. Identity documents and
            BVN/NIN values are never shown here.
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
          {DONE[query.done] ?? "Account status updated."}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">In view</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{customers.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Active</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{active}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">Suspended or closed</p>
          <p className="mt-1 text-[1.375rem] font-semibold text-ink-900">{blocked}</p>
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
                  placeholder="Name, email or phone"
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
                <option value="restricted">Restricted</option>
                <option value="suspended">Suspended</option>
                <option value="closed">Closed</option>
              </select>
            </label>
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
            {search || status ? (
              <Link href="/admin/users" className="text-[0.75rem] font-medium text-muted hover:text-ink-900">
                Clear
              </Link>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="p-6 text-[0.8125rem] text-danger-700">
            Could not load customers: {error.message}
          </CardContent>
        </Card>
      ) : customers.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            {search || status ? "No accounts match that search." : "No customer accounts yet."}
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {customers.map((customer) => {
            const name =
              [customer.first_name, customer.last_name].filter(Boolean).join(" ") || "Unnamed customer";
            const canSuspend = ["active", "restricted"].includes(customer.status);
            const canReinstate = ["suspended", "closed"].includes(customer.status);

            return (
              <li key={customer.id}>
                <Card>
                  <CardContent className="space-y-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-semibold text-ink-900">
                          {name}
                          <Badge variant={STATUS_VARIANT[customer.status] ?? "neutral"}>
                            {customer.status}
                          </Badge>
                          {customer.onboarding_step !== "complete" ? (
                            <span className="text-[0.625rem] font-medium text-subtle">
                              onboarding: {customer.onboarding_step}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 break-all text-[0.6875rem] text-subtle">
                          {customer.email ?? "No email"}
                          {customer.phone ? ` · ${customer.phone}` : ""}
                        </p>
                        <p className="mt-0.5 text-[0.625rem] text-subtle">
                          Joined {day(customer.created_at)} · last sign-in {day(customer.last_sign_in_at)}
                        </p>
                      </div>
                    </div>

                    {canManage ? (
                      <details className="rounded-lg border border-line bg-canvas px-3 py-2">
                        <summary className="cursor-pointer text-[0.6875rem] font-medium text-muted">
                          Manage access
                        </summary>
                        <form action={setUserStatusAction} className="mt-3 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="user_id" value={customer.id} />
                          <label className="min-w-[12rem] flex-1">
                            <span className="text-[0.625rem] font-medium text-muted">
                              Reason (saved in the audit log)
                            </span>
                            <input
                              name="reason"
                              required
                              minLength={10}
                              placeholder="Why is access changing?"
                              className="mt-1 block h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.75rem]"
                            />
                          </label>
                          {canSuspend ? (
                            <>
                              <Button type="submit" name="status" value="suspended" variant="danger" size="sm">
                                Suspended
                              </Button>
                              <Button type="submit" name="status" value="closed" variant="secondary" size="sm">
                                Close account
                              </Button>
                            </>
                          ) : null}
                          {canReinstate ? (
                            <Button type="submit" name="status" value="active" variant="primary" size="sm">
                              <UserCheck className="size-3.5" aria-hidden />
                              Reinstate
                            </Button>
                          ) : null}
                        </form>
                        <p className="mt-2 flex items-start gap-1.5 text-[0.625rem] leading-relaxed text-subtle">
                          <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                          Suspending or closing blocks new sign-ins immediately. Reinstating allows
                          sign-in again. You cannot change your own account.
                        </p>
                      </details>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Showing the 100 most recent matches. Status changes are recorded with your account and reason.
      </p>
    </div>
  );
}
