"use client";

import { Button } from "@/components/ui/primitives";
import { saveNotificationPreferencesAction } from "@/server/actions/support";

export type PreferenceRow = {
  readonly category: string;
  readonly channel: string;
  readonly enabled: boolean;
};

const CATEGORIES = [
  { key: "security", label: "Security", note: "Sign-ins, account changes. Always on in the app." },
  { key: "transaction", label: "Account activity", note: "Confirmations, repayments and decisions." },
  { key: "reminder", label: "Reminders", note: "Savings and repayment due dates." },
  { key: "marketing", label: "Offers", note: "Optional. Only sent if you opt in." },
] as const;

const CHANNELS = [
  { key: "in_app", label: "In app" },
  { key: "email", label: "Email" },
  { key: "sms", label: "SMS" },
] as const;

export function NotificationPreferencesForm({
  rows,
  reminderTime,
}: {
  readonly rows: ReadonlyArray<PreferenceRow>;
  readonly reminderTime: string;
}) {
  const isOn = (category: string, channel: string): boolean =>
    rows.find((row) => row.category === category && row.channel === channel)?.enabled ??
    (category !== "marketing" && channel !== "sms");

  return (
    <form action={saveNotificationPreferencesAction} className="space-y-3">
      <div className="grid gap-2 text-[0.6875rem] sm:grid-cols-[1fr_repeat(3,4.5rem)]">
        <span className="hidden font-semibold uppercase tracking-[0.08em] text-subtle sm:block">
          Category
        </span>
        {CHANNELS.map((channel) => (
          <span
            key={channel.key}
            className="text-center font-semibold uppercase tracking-[0.08em] text-subtle"
          >
            {channel.label}
          </span>
        ))}

        {CATEGORIES.map((category) => (
          <div
            key={category.key}
            className="grid gap-2 border-t border-line py-2.5 sm:col-span-4 sm:grid-cols-[1fr_repeat(3,4.5rem)] sm:items-center"
          >
            <div>
              <p className="text-[0.75rem] font-medium text-ink-900">{category.label}</p>
              <p className="text-[0.625rem] leading-relaxed text-muted">{category.note}</p>
            </div>
            {CHANNELS.map((channel) => {
              const locked = category.key === "security" && channel.key === "in_app";
              return (
                <label key={channel.key} className="flex items-center justify-center gap-1.5">
                  <input
                    type="checkbox"
                    name={`pref_${category.key}_${channel.key}`}
                    defaultChecked={isOn(category.key, channel.key)}
                    disabled={locked}
                    aria-label={`${category.label} via ${channel.label}`}
                    className="size-4 rounded border-line accent-[#16A34A] disabled:opacity-70"
                  />
                  {locked ? <span className="text-[0.5625rem] text-subtle">on</span> : null}
                </label>
              );
            })}
          </div>
        ))}
      </div>

      <div className="max-w-[10rem]">
        <label htmlFor="reminder_time" className="mb-1 block text-[0.6875rem] font-medium text-ink-900">
          Reminder time
        </label>
        <input
          id="reminder_time"
          name="reminder_time"
          type="time"
          defaultValue={reminderTime.slice(0, 5) || "08:00"}
          className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-[0.8125rem] outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
        />
      </div>

      <Button type="submit" size="sm" variant="primary">
        Save preferences
      </Button>
    </form>
  );
}
