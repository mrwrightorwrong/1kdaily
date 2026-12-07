import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardContent, buttonVariants } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

/* -------------------------------------------------------------------------- */
/* Page shell                                                                  */
/* -------------------------------------------------------------------------- */

export function AdminPage({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={cn("animate-rise space-y-5", className)}>{children}</div>;
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  icon: Icon,
  badges,
  actions,
}: {
  readonly eyebrow?: string;
  readonly title: string;
  readonly description?: string;
  readonly icon?: LucideIcon;
  readonly badges?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <span className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <Icon className="size-5" strokeWidth={1.9} aria-hidden />
          </span>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-brand-700">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-[1.625rem] font-semibold tracking-[-0.025em] text-ink-900 sm:text-[1.75rem]">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 max-w-3xl text-[0.8125rem] leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
      </div>
      {badges || actions ? (
        <div className="flex flex-wrap items-center gap-2">
          {badges}
          {actions}
        </div>
      ) : null}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Stats                                                                       */
/* -------------------------------------------------------------------------- */

type StatTone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const STAT_TONE: Record<StatTone, string> = {
  neutral: "bg-canvas text-muted ring-1 ring-line",
  brand: "bg-brand-50 text-brand-700",
  success: "bg-brand-50 text-brand-700",
  warning: "bg-warn-50 text-[#8a5a00]",
  danger: "bg-danger-50 text-danger-700",
  info: "bg-info-50 text-[#0369a1]",
};

export function AdminStatGrid({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-4", className)}>{children}</div>
  );
}

export function AdminStat({
  icon: Icon,
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: StatTone;
  readonly href?: string;
}) {
  const body = (
    <Card
      className={cn(
        "h-full p-4 transition-[border-color,box-shadow] duration-150",
        href && "group-hover:border-line-strong group-hover:shadow-raised",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn("grid size-9 shrink-0 place-items-center rounded-xl", STAT_TONE[tone])}
          aria-hidden
        >
          <Icon className="size-4" strokeWidth={2} />
        </span>
        {href ? (
          <ArrowUpRight
            className="size-3.5 shrink-0 text-subtle opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden
          />
        ) : null}
      </div>
      <p className="mt-3 text-[0.5625rem] font-semibold uppercase tracking-[0.1em] text-subtle">
        {label}
      </p>
      <p className="mt-1 text-[1.375rem] font-semibold leading-none text-ink-900">{value}</p>
      {hint ? <p className="mt-1.5 text-[0.625rem] leading-relaxed text-subtle">{hint}</p> : null}
    </Card>
  );

  if (!href) return body;
  return (
    <Link href={href} className="group block rounded-card focus-visible:outline-none">
      {body}
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Sections                                                                    */
/* -------------------------------------------------------------------------- */

export function AdminSection({
  title,
  description,
  action,
  children,
  className,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <section className={cn("space-y-2.5", className)}>
      {title || description || action ? (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            {title ? (
              <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-ink-900">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-0.5 text-[0.75rem] leading-relaxed text-muted">{description}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Tables                                                                      */
/* -------------------------------------------------------------------------- */

export const ADMIN_TH =
  "px-4 py-2.5 text-left text-[0.5625rem] font-semibold uppercase tracking-[0.1em] text-subtle";
export const ADMIN_THEAD_ROW = "border-b border-line bg-canvas/50";
export const ADMIN_TR =
  "border-b border-line align-middle transition-colors last:border-0 hover:bg-canvas/60";
export const ADMIN_TD = "px-4 py-3";

export function AdminTableShell({
  children,
  minWidth = "44rem",
  className,
}: {
  readonly children: ReactNode;
  readonly minWidth?: string;
  readonly className?: string;
}) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left" style={{ minWidth }}>
            {children}
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty state and notes                                                       */
/* -------------------------------------------------------------------------- */

export function AdminEmpty({
  icon: Icon,
  title,
  description,
  action,
}: {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span className="grid size-11 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
          <Icon className="size-5" strokeWidth={1.8} aria-hidden />
        </span>
        <div>
          <p className="text-[0.875rem] font-semibold text-ink-900">{title}</p>
          <p className="mt-1 max-w-[46ch] text-[0.75rem] leading-relaxed text-muted">{description}</p>
        </div>
        {action}
      </CardContent>
    </Card>
  );
}

export function AdminRestricted({
  permission,
  title = "Restricted",
  description,
}: {
  readonly permission: string;
  readonly title?: string;
  readonly description?: string;
}) {
  return (
    <AdminPage>
      <Card>
        <CardContent className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-canvas text-muted ring-1 ring-line">
            <Lock className="size-5" strokeWidth={1.9} aria-hidden />
          </span>
          <div>
            <h1 className="text-[1.25rem] font-semibold text-ink-900">{title}</h1>
            <p className="mx-auto mt-2 max-w-[44ch] text-[0.8125rem] leading-relaxed text-muted">
              {description ?? (
                <>
                  Your account does not hold the{" "}
                  <code className="rounded bg-canvas px-1 py-0.5 text-[0.75rem] text-ink-900">
                    {permission}
                  </code>{" "}
                  permission. Ask a platform administrator to grant it through a role if you need
                  access.
                </>
              )}
            </p>
          </div>
          <Link
            href="/admin"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-1")}
          >
            Back to console
          </Link>
        </CardContent>
      </Card>
    </AdminPage>
  );
}

export function AdminNote({
  icon: Icon,
  children,
  tone = "neutral",
}: {
  readonly icon: LucideIcon;
  readonly children: ReactNode;
  readonly tone?: "neutral" | "brand";
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl border p-3.5",
        tone === "brand" ? "border-brand-200 bg-brand-50/50" : "border-line bg-surface",
      )}
    >
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", tone === "brand" ? "text-brand-700" : "text-muted")}
        strokeWidth={1.9}
        aria-hidden
      />
      <p className="text-[0.6875rem] leading-relaxed text-muted">{children}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Notices                                                                     */
/* -------------------------------------------------------------------------- */

export function AdminAlert({ children }: { readonly children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]"
    >
      {children}
    </div>
  );
}

export function AdminFlash({ children }: { readonly children: ReactNode }) {
  return (
    <div
      role="status"
      className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800"
    >
      {children}
    </div>
  );
}
