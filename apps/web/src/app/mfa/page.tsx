import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { MfaChallenge } from "@/components/auth/mfa-challenge";
import { safeNextPath } from "@/lib/form";
import { requireUser } from "@/server/auth/session";
import { signOutAction } from "@/server/actions/auth";
import { createSupabaseServerClient } from "@/server/supabase/server";

export const metadata: Metadata = {
  title: "Two-factor check",
  robots: { index: false, follow: false },
};

export default async function MfaPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await requireUser();
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const destination = next.startsWith("/mfa") ? "/app" : next;

  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const [{ data: assurance }, { data: factorData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(session?.access_token),
    supabase.auth.mfa.listFactors(),
  ]);

  const factor = (factorData?.totp ?? []).find((entry) => entry.status === "verified");
  if (!factor || assurance?.currentLevel === "aal2") {
    redirect(destination);
  }

  return (
    <AuthShell
      title="One more step"
      subtitle="Enter the six-digit code from the authenticator app you added to this account."
      footer={
        <form action={signOutAction}>
          <button type="submit" className="font-semibold text-brand-700 hover:underline">
            Sign out instead
          </button>
        </form>
      }
    >
      <MfaChallenge factorId={factor.id} next={destination} />
    </AuthShell>
  );
}
