import type { Metadata } from "next";
import Link from "next/link";
import {
  Ban,
  ChevronDown,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserRound,
  Users,
  UserX,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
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

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "restricted", label: "Restricted" },
  { value: "suspended", label: "Suspended" },
  { value: "closed", label: "Closed" },
] as const;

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

function initials(row: DirectoryRow): string {
  const fromName = `${row.first_name.charAt(0)}${row.last_name.charAt(0)}`.trim();
  if (fromName) return fromName.toUpperCase();
  return (row.email ?? "??").slice(0, 2).toUpperCase();
}

function displayName(row: DirectoryRow): string {
  return [row.first_name, row.last_name].filter(Boolean).join(" ") || "Unnamed customer";
}

function Stat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: number;
  readonly tone: "neutral" | "brand" | "warn" | "danger";
}) {
  const toneClass = {
    neutral: "bg-canvas text-muted ring-1 ring-line",
    brand: "bg-brand-50 text-brand-700",
    warn: "bg-warn-50 text-[#8a5a00]",
    danger: "bg-danger-50 text-danger-700",
  }[tone];

  return (
    <Card className="flex items-center gap-3 p-4">
      <span
        className={cn("grid size-10 shrink-0 place-items-center rounded-xl", toneClass)}
        aria-hidden
      >
        <Icon className="size-[1.05rem]" strokeWidth={2} />
      </span>
      <div className="min-w-0">
        <p className="text-[0.5625rem] uppercase tracking-[0.1em] text-subtle">{label}</p>
        <p className="mt-1 text-[1.375rem] font-semibold leading-none text-ink-900">{value}</p>
      </div>
    </Card>
  );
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
  const restricted = customers.filter((row) => row.status === "restricted").length;
  const blocked = customers.filter((row) => ["suspended", "closed"].includes(row.status)).length;

  const filterHref = (nextStatus: string) => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (nextStatus) params.set("status", nextStatus);
    const qs = params.toString();
    return qs ? `/admin/users?${qs}` : "/admin/users";
  };

  const rowGrid =
    "flex flex-col gap-2 md:flex-row md:flex-nowrap md:items-center md:gap-4";

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-brand-700">
            Directory
          </p>
          <h1 className="mt-1 text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">
            Customers
          </h1>
          <p className="mt-1 max-w-2xl text-[0.8125rem] leading-relaxed text-muted">
            Find an account, check its status and restrict access when needed. Identity documents and
            BVN/NIN values are never shown here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral">Staff only</Badge>
          <Badge variant="brand">{customers.length} in view</Badge>
        </div>
      </div>

      {query.error ? (
        <div
          role="alert"
          className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]"
        >
          {query.error}
        </div>
      ) : null}
      {query.done ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800"
        >
          <ShieldCheck className="size-4 shrink-0" aria-hidden />
          {DONE[query.done] ?? "Account status updated."}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Users} label="In view" value={customers.length} tone="neutral" />
        <Stat icon={UserCheck} label="Active" value={active} tone="brand" />
        <Stat icon={ShieldAlert} label="Restricted" value={restricted} tone="warn" />
        <Stat icon={Ban} label="Suspended or closed" value={blocked} tone="danger" />
      </div>

      <Card>
        <CardContent className="space-y-3 p-3">
          <form method="get" className="flex flex-wrap items-center gap-2">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            <label className="min-w-[16rem] flex-1">
              <span className="sr-only">Search customers</span>
              <span className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 transition-colors focus-within:border-line-strong">
                <Search className="size-3.5 shrink-0 text-subtle" aria-hidden />
                <input
                  name="q"
                  defaultValue={search}
                  placeholder="Name, email or phone"
                  className="h-9 w-full bg-transparent text-[0.8125rem] outline-none"
                />
              </span>
            </label>
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
            {search || status ? (
              <Link
                href="/admin/users"
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[0.75rem] font-medium text-muted transition-colors hover:bg-canvas hover:text-ink-900"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Reset
              </Link>
            ) : null}
          </form>

          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_FILTERS.map((filter) => {
              const selected = status === filter.value;
              return (
                <Link
                  key={filter.value || "all"}
                  href={filterHref(filter.value)}
                  aria-current={selected ? "true" : undefined}
                  className={cn(
                    "inline-flex h-7 items-center rounded-full px-3 text-[0.6875rem] font-semibold transition-colors",
                    selected
                      ? "bg-ink-900 text-white"
                      : "bg-canvas text-muted hover:bg-line hover:text-ink-900",
                  )}
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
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
          <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <span className="grid size-11 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
              <Users className="size-5" strokeWidth={1.8} aria-hidden />
            </span>
            <div>
              <p className="text-[0.875rem] font-semibold text-ink-900">
                {search || status ? "No accounts match that search" : "No customer accounts yet"}
              </p>
              <p className="mt-1 text-[0.75rem] text-muted">
                {search || status
                  ? "Try a different name, email or status."
                  : "New customers will appear here once they sign up."}
              </p>
            </div>
            {search || status ? (
              <Link href="/admin/users" className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
                Reset filters
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="hidden items-center gap-4 border-b border-line px-4 py-2.5 text-[0.5625rem] font-semibold uppercase tracking-[0.1em] text-subtle md:flex">
              <span className="min-w-0 flex-1">Customer</span>
              <span className="hidden w-40 shrink-0 lg:block">Contact</span>
              <span className="w-24 shrink-0">Status</span>
              <span className="hidden w-32 shrink-0 xl:block">Onboarding</span>
              <span className="hidden w-24 shrink-0 xl:block">Joined</span>
              <span className="hidden w-24 shrink-0 xl:block">Last sign-in</span>
              <span className="w-8 shrink-0 text-right">
                <span className="sr-only">Manage</span>
              </span>
            </div>

            <ul className="divide-y divide-line">
              {customers.map((customer) => {
                const canSuspend = ["active", "restricted"].includes(customer.status);
                const canReinstate = ["suspended", "closed"].includes(customer.status);
                const onboardingDone = customer.onboarding_step === "complete";

                return (
                  <li key={customer.id}>
                    <details className="group relative">
                      <summary
                        className={cn(
                          rowGrid,
                          "cursor-pointer list-none px-4 py-3 pr-10 outline-none transition-colors hover:bg-canvas/70 focus-visible:bg-canvas md:pr-4 [&::-webkit-details-marker]:hidden",
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-[0.6875rem] font-semibold uppercase text-brand-700 ring-1 ring-brand-100">
                            {initials(customer)}
                          </span>
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] font-semibold text-ink-900">
                              <span className="truncate">{displayName(customer)}</span>
                              <span className="md:hidden">
                                <Badge variant={STATUS_VARIANT[customer.status] ?? "neutral"}>
                                  {customer.status}
                                </Badge>
                              </span>
                            </p>
                            <p className="truncate text-[0.6875rem] text-subtle">
                              {customer.email ?? "No email"}
                            </p>
                            <p className="mt-0.5 truncate text-[0.625rem] text-subtle lg:hidden">
                              {customer.phone ?? "No phone"}
                            </p>
                          </div>
                        </div>

                        <div className="hidden w-40 shrink-0 lg:block">
                          <p className="truncate text-[0.6875rem] text-muted">
                            {customer.phone ?? "No phone"}
                          </p>
                        </div>

                        <div className="hidden w-24 shrink-0 md:block">
                          <Badge variant={STATUS_VARIANT[customer.status] ?? "neutral"}>
                            {customer.status}
                          </Badge>
                        </div>

                        <div className="hidden w-32 shrink-0 xl:block">
                          {onboardingDone ? (
                            <span className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-brand-700">
                              <ShieldCheck className="size-3" aria-hidden />
                              Complete
                            </span>
                          ) : (
                            <span className="text-[0.6875rem] capitalize text-muted">
                              {customer.onboarding_step.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>

                        <div className="hidden w-24 shrink-0 text-[0.6875rem] text-muted xl:block">
                          {day(customer.created_at)}
                        </div>

                        <div className="hidden w-24 shrink-0 text-[0.6875rem] text-muted xl:block">
                          {day(customer.last_sign_in_at)}
                        </div>

                        <span className="absolute right-3 top-3 flex items-center text-subtle md:static md:w-8 md:shrink-0 md:justify-end">
                          <ChevronDown
                            className="size-4 transition-transform group-open:rotate-180"
                            aria-hidden
                          />
                        </span>
                      </summary>

                      <div className="border-t border-line bg-canvas/50 px-4 py-4">
                        <div className="flex flex-wrap items-center gap-4 text-[0.6875rem] text-muted md:hidden">
                          <span>
                            <span className="text-subtle">Joined</span> {day(customer.created_at)}
                          </span>
                          <span>
                            <span className="text-subtle">Last sign-in</span>{" "}
                            {day(customer.last_sign_in_at)}
                          </span>
                          {!onboardingDone ? (
                            <span className="capitalize">
                              <span className="text-subtle">Onboarding</span>{" "}
                              {customer.onboarding_step.replace(/_/g, " ")}
                            </span>
                          ) : null}
                        </div>

                        {canManage ? (
                          <form
                            action={setUserStatusAction}
                            className="mt-3 grid gap-3 md:mt-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
                          >
                            <input type="hidden" name="user_id" value={customer.id} />
                            <label className="block">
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
                            <div className="flex flex-wrap items-center gap-2">
                              {canSuspend ? (
                                <>
                                  <Button
                                    type="submit"
                                    name="status"
                                    value="suspended"
                                    variant="danger"
                                    size="sm"
                                  >
                                    <UserX className="size-3.5" aria-hidden />
                                    Suspend
                                  </Button>
                                  <Button
                                    type="submit"
                                    name="status"
                                    value="closed"
                                    variant="secondary"
                                    size="sm"
                                  >
                                    Close account
                                  </Button>
                                </>
                              ) : null}
                              {canReinstate ? (
                                <Button
                                  type="submit"
                                  name="status"
                                  value="active"
                                  variant="primary"
                                  size="sm"
                                >
                                  <UserCheck className="size-3.5" aria-hidden />
                                  Reinstate
                                </Button>
                              ) : null}
                            </div>
                          </form>
                        ) : (
                          <p className="mt-3 flex items-center gap-1.5 text-[0.6875rem] text-subtle md:mt-0">
                            <UserRound className="size-3.5 shrink-0" aria-hidden />
                            You can view accounts but not change their status.
                          </p>
                        )}

                        <p className="mt-3 flex items-start gap-1.5 text-[0.625rem] leading-relaxed text-subtle">
                          <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                          Suspending or closing blocks new sign-ins immediately. Reinstating allows
                          sign-in again. You cannot change your own account.
                        </p>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Showing the 100 most recent matches. Status changes are recorded with your account and reason.
      </p>
    </div>
  );
}
