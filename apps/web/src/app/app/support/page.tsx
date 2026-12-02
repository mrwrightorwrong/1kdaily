import type { Metadata } from "next";
import { LifeBuoy, MessageSquare } from "lucide-react";
import { TicketForm } from "@/components/support/ticket-form";
import { Badge, Card, CardContent, EmptyState } from "@/components/ui/primitives";
import { relativeTime } from "@/lib/notifications";
import { requireProfile } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Help & Support" };

type Ticket = {
  id: string;
  reference: string;
  category: string;
  subject: string;
  body: string;
  status: string;
  reply: string | null;
  replied_at: string | null;
  created_at: string;
};

const FAQ = [
  {
    question: "When does a contribution count?",
    answer:
      "Only after Paystack confirms the payment to our server. A pending payment never changes your record, and you will see it as confirmed on the plan page.",
  },
  {
    question: "Is a credit limit a loan approval?",
    answer:
      "No. Eligibility is an assessment of your savings record and affordability. Every loan also needs an offer, your acceptance and a separate review before disbursement.",
  },
  {
    question: "Who can see my savings and identity records?",
    answer:
      "You and staff with the relevant permission. Full BVN/NIN values are never stored by 1kDaily; staff see only masked fragments.",
  },
  {
    question: "What happens when I pay a loan?",
    answer:
      "The verified amount is allocated to your instalments in order and posted to the ledger. The loan closes when the last instalment is paid.",
  },
];

const STATUS_VARIANT: Record<string, "warning" | "success" | "neutral"> = {
  open: "warning",
  answered: "success",
  closed: "neutral",
};

export default async function SupportPage() {
  const profile = await requireProfile();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("support_tickets")
    .select("id, reference, category, subject, body, status, reply, replied_at, created_at")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);

  const tickets = (data ?? []) as unknown as Ticket[];

  return (
    <div className="animate-rise space-y-4">
      <div>
        <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">
          Help & Support
        </h1>
        <p className="mt-1 text-[0.8125rem] text-muted">
          Answers to common questions, and a private line to the operations team.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-3 py-4">
          <h2 className="text-[0.9375rem] font-semibold text-ink-900">Frequently asked</h2>
          <ul className="space-y-3">
            {FAQ.map((item) => (
              <li key={item.question} className="rounded-xl border border-line px-3.5 py-3">
                <p className="text-[0.8125rem] font-medium text-ink-900">{item.question}</p>
                <p className="mt-1 text-[0.75rem] leading-relaxed text-muted">{item.answer}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 py-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="size-4 text-brand-700" strokeWidth={1.9} aria-hidden />
              <h2 className="text-[0.9375rem] font-semibold text-ink-900">Ask support</h2>
            </div>
            <TicketForm />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0">
            <p className="border-b border-line px-4 py-3 text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-subtle">
              Your tickets
            </p>
            {tickets.length === 0 ? (
              <EmptyState
                icon={LifeBuoy}
                title="No tickets yet"
                description="Questions you send to support will appear here with their replies."
              />
            ) : (
              <ul className="divide-y divide-line">
                {tickets.map((ticket) => (
                  <li key={ticket.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[0.8125rem] font-medium text-ink-900">{ticket.subject}</p>
                      <Badge variant={STATUS_VARIANT[ticket.status] ?? "neutral"}>{ticket.status}</Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-[0.625rem] text-subtle">
                      {ticket.reference} · {relativeTime(ticket.created_at)}
                    </p>
                    <p className="mt-1.5 text-[0.75rem] leading-relaxed text-muted">{ticket.body}</p>
                    {ticket.reply ? (
                      <div className="mt-2 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-2">
                        <p className="text-[0.6875rem] font-medium text-brand-800">Support replied</p>
                        <p className="mt-0.5 text-[0.75rem] leading-relaxed text-body">{ticket.reply}</p>
                        {ticket.replied_at ? (
                          <p className="mt-1 text-[0.625rem] text-subtle">
                            {relativeTime(ticket.replied_at)}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
