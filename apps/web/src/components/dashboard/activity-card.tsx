import { ArrowDownLeft, ArrowUpRight, Receipt } from "lucide-react";
import Link from "next/link";
import {
  Badge,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui/primitives";
import { relativeTime } from "@/lib/notifications";
import type { ActivityItem } from "@/server/dashboard/activity";

const ICONS = {
  contribution: ArrowDownLeft,
  repayment: Receipt,
  withdrawal: ArrowUpRight,
} as const;

export function ActivityCard({ items }: { readonly items: ReadonlyArray<ActivityItem> }) {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>Recent activity</CardTitle>
          <p className="mt-1 text-[0.75rem] text-muted">Confirmed transactions and ledger events.</p>
        </div>
        <Link
          href="/app/transactions"
          className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-brand-700 hover:underline"
        >
          All
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </CardHeader>

      <CardContent className="flex-1">
        {items.length === 0 ? (
          <EmptyState
            compact
            icon={Receipt}
            title="No transactions yet"
            description="Contributions, withdrawals, disbursements and repayments will appear here with a reference and status."
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const Icon = ICONS[item.kind];
              return (
                <li key={`${item.kind}-${item.id}`} className="flex items-start gap-2.5 py-2.5">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon className="size-3.5" strokeWidth={1.9} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[0.75rem] font-medium text-ink-900">{item.label}</p>
                      <span className="text-[0.75rem] font-semibold text-ink-900">
                        ₦{(Number(item.amountKobo) / 100).toLocaleString("en-NG", {
                          maximumFractionDigits: 0,
                        })}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-[0.625rem] text-subtle">{item.reference}</span>
                      <Badge variant={item.status === "confirmed" ? "success" : "neutral"}>
                        {item.status}
                      </Badge>
                      <span className="text-[0.625rem] text-subtle">{relativeTime(item.at)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <CardFooter>
        <p className="text-[0.625rem] leading-relaxed text-subtle">
          Entries appear only after server-side verification. Pending or failed payments are never
          shown as savings.
        </p>
      </CardFooter>
    </Card>
  );
}
