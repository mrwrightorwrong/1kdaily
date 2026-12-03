import type { Metadata } from "next";
import { KeyRound, ShieldCheck } from "lucide-react";
import { ChangePasswordForm } from "@/components/profile/forms";
import { MfaPanel } from "@/components/security/mfa-panel";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { requireProfile } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const profile = await requireProfile();
  const supabase = await createSupabaseServerClient();
  const { data: factorData } = await supabase.auth.mfa.listFactors();
  const factors = (factorData?.totp ?? [])
    .filter((factor) => factor.status === "verified")
    .map((factor) => ({
      id: factor.id,
      friendly_name: factor.friendly_name ?? null,
      created_at: factor.created_at,
    }));

  return (
    <div className="animate-rise space-y-4">
      <div>
        <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink-900">Security</h1>
        <p className="mt-1 text-[0.8125rem] text-muted">
          Protect the account that holds your savings record.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Password</CardTitle>
              <p className="mt-1 text-[0.75rem] text-muted">
                Changing your password requires your current one.
              </p>
            </div>
            <span className="grid size-8 place-items-center rounded-lg bg-canvas text-muted">
              <KeyRound className="size-4" strokeWidth={1.9} aria-hidden />
            </span>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Two-factor authentication</CardTitle>
                <p className="mt-1 text-[0.75rem] text-muted">
                  A second factor for sign-in, using an authenticator app.
                </p>
              </div>
              <Badge variant={factors.length > 0 ? "success" : "warning"}>
                {factors.length > 0 ? "Enabled" : "Not enabled"}
              </Badge>
            </CardHeader>
            <CardContent>
              <MfaPanel initialFactors={factors} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Account protection</CardTitle>
                <p className="mt-1 text-[0.75rem] text-muted">What is already enforced.</p>
              </div>
              <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <ShieldCheck className="size-4" strokeWidth={1.9} aria-hidden />
              </span>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-[0.75rem] leading-relaxed text-muted">
                <li>· Sessions are refreshed and revalidated with the auth server on every request.</li>
                <li>· When two-factor authentication is enabled, protected pages require an authenticator code.</li>
                <li>· Row-level security isolates your profile, consent and affordability data.</li>
                <li>· Identity numbers are never stored; only a masked record and a one-way digest.</li>
                <li>
                  · Signed in as <span className="font-medium text-ink-900">{profile.email}</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
