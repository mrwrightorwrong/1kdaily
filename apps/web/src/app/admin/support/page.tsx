import type { Metadata } from "next";
import { Badge, Button, Card, CardContent } from "@/components/ui/primitives";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { replySupportTicketAction } from "@/server/actions/support";
import { relativeTime } from "@/lib/notifications";

export const metadata: Metadata = { title: "Support", robots: { index: false } };

type Ticket = {
  id: string;
  reference: string;
  user_id: string;
  category: string;
  subject: string;
  body: string;
  status: string;
  reply: string | null;
  created_at: string;
};

const STATUS_VARIANT: Record<string, "warning" | "success" | "neutral"> = {
  open: "warning",
  answered: "success",
  closed: "neutral",
};

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  await requireUser();
  const permissions = await getPermissions();
  const query = await searchParams;

  if (!permissions.includes("users:read")) {
    return (
      <div className="space-y-3">
        <h1 className="text-[1.5rem] font-semibold text-ink-900">Support</h1>
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            You need the users:read permission to view customer tickets.
          </CardContent>
        </Card>
      </div>
    );
  }

  const admin = createSupabaseAdminClient();
  const [{ data: ticketData }, { data: profileData }] = await Promise.all([
    admin
      .from("support_tickets")
      .select("id, reference, user_id, category, subject, body, status, reply, created_at")
      .order("created_at", { ascending: true })
      .limit(50),
    admin.from("user_profiles").select("id, email, first_name, last_name").limit(2000),
  ]);

  const tickets = (ticketData ?? []) as unknown as Ticket[];
  const profiles = new Map(
    ((profileData ?? []) as Array<{ id: string; email: string }>).map((row) => [row.id, row.email] as const),
  );
  const open = tickets.filter((ticket) => ticket.status !== "closed").length;

  return (
    <div className="animate-rise space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Support</h1>
          <p className="mt-1 text-[0.8125rem] text-muted">
            Customer questions. Replies are shown in the app and sent through the customer's chosen
            channels.
          </p>
        </div>
        <Badge variant={open === 0 ? "success" : "warning"}>{open} open</Badge>
      </div>

      {query.error ? (
        <div role="alert" className="rounded-xl border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-[0.75rem] text-[#8f1d1d]">
          {query.error}
        </div>
      ) : null}
      {query.done ? (
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-3 text-[0.75rem] text-brand-800">
          Reply sent.
        </div>
      ) : null}

      {tickets.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">No tickets yet.</CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <Card>
                <CardContent className="space-y-3 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[0.875rem] font-medium text-ink-900">{ticket.subject}</p>
                      <p className="mt-0.5 text-[0.625rem] text-subtle">
                        {ticket.reference} · {profiles.get(ticket.user_id) ?? "customer"} ·{" "}
                        {ticket.category} · {relativeTime(ticket.created_at)}
                      </p>
                    </div>
                    <Badge variant={STATUS_VARIANT[ticket.status] ?? "neutral"}>{ticket.status}</Badge>
                  </div>
                  <p className="text-[0.75rem] leading-relaxed text-muted">{ticket.body}</p>
                  {ticket.reply ? (
                    <p className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-2 text-[0.75rem] leading-relaxed text-brand-900">
                      {ticket.reply}
                    </p>
                  ) : null}
                  {ticket.status !== "closed" ? (
                    <form action={replySupportTicketAction} className="flex flex-wrap gap-2">
                      <input type="hidden" name="ticket_id" value={ticket.id} />
                      <textarea
                        name="reply"
                        required
                        minLength={10}
                        maxLength={2000}
                        placeholder="Reply to the customer (min 10 characters)"
                        className="min-h-16 min-w-[16rem] flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-[0.75rem] outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
                      />
                      <Button type="submit" variant="primary" size="sm">
                        Send reply
                      </Button>
                    </form>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
