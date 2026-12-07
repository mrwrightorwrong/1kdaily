import type { Metadata } from "next";
import { MessageSquare, MessagesSquare, Clock3, CheckCircle2 } from "lucide-react";
import {
  AdminEmpty,
  AdminFlash,
  AdminAlert,
  AdminPage,
  AdminPageHeader,
  AdminStat,
  AdminStatGrid,
} from "@/components/admin/admin-ui";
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
      <AdminPage>
        <AdminPageHeader eyebrow="Customers" title="Support" icon={MessageSquare} />
        <Card>
          <CardContent className="p-8 text-center text-[0.8125rem] text-muted">
            You need the <code className="text-[0.75rem]">users:read</code> permission to view
            customer tickets.
          </CardContent>
        </Card>
      </AdminPage>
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
  const open = tickets.filter((ticket) => ticket.status === "open").length;
  const answered = tickets.filter((ticket) => ticket.status === "answered").length;
  const closed = tickets.filter((ticket) => ticket.status === "closed").length;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Customers"
        title="Support"
        description="Customer questions. Replies appear in the app and are sent through each customer's chosen channels."
        icon={MessagesSquare}
        badges={<Badge variant={open === 0 ? "success" : "warning"}>{open} open</Badge>}
      />

      {query.error ? <AdminAlert>{query.error}</AdminAlert> : null}
      {query.done ? <AdminFlash>Reply sent.</AdminFlash> : null}

      <AdminStatGrid>
        <AdminStat icon={Clock3} label="Open" value={open} tone="warning" />
        <AdminStat icon={CheckCircle2} label="Answered" value={answered} tone="success" />
        <AdminStat icon={MessageSquare} label="Closed" value={closed} tone="neutral" />
        <AdminStat icon={MessagesSquare} label="In view" value={tickets.length} tone="brand" />
      </AdminStatGrid>

      {tickets.length === 0 ? (
        <AdminEmpty
          icon={MessagesSquare}
          title="No tickets yet"
          description="When a customer sends a message it will appear here for a staff reply."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <Card className="h-full">
                <CardContent className="flex h-full flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[0.9375rem] font-semibold text-ink-900">{ticket.subject}</p>
                      <p className="mt-0.5 truncate text-[0.625rem] text-subtle">
                        {ticket.reference} · {profiles.get(ticket.user_id) ?? "customer"} ·{" "}
                        {ticket.category} · {relativeTime(ticket.created_at)}
                      </p>
                    </div>
                    <Badge variant={STATUS_VARIANT[ticket.status] ?? "neutral"}>{ticket.status}</Badge>
                  </div>

                  <p className="text-[0.8125rem] leading-relaxed text-muted">{ticket.body}</p>

                  {ticket.reply ? (
                    <div className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5">
                      <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.1em] text-brand-700">
                        Reply
                      </p>
                      <p className="mt-1 text-[0.75rem] leading-relaxed text-brand-800">{ticket.reply}</p>
                    </div>
                  ) : null}

                  {ticket.status !== "closed" ? (
                    <form
                      action={replySupportTicketAction}
                      className="mt-auto flex flex-wrap items-end gap-2 border-t border-line pt-3"
                    >
                      <input type="hidden" name="ticket_id" value={ticket.id} />
                      <label className="min-w-[12rem] flex-1">
                        <span className="sr-only">Reply to the customer</span>
                        <textarea
                          name="reply"
                          required
                          minLength={10}
                          maxLength={2000}
                          placeholder="Reply to the customer (min 10 characters)"
                          className="min-h-16 w-full rounded-xl border border-line bg-surface px-3 py-2 text-[0.75rem] outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
                        />
                      </label>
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
    </AdminPage>
  );
}
