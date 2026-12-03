"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { TextField } from "@/components/forms/primitives";
import { Button } from "@/components/ui/primitives";
import { getSupabaseBrowserClient } from "@/server/supabase/browser";

type Factor = {
  readonly id: string;
  readonly friendly_name: string | null;
  readonly created_at: string;
};

type Enrollment = {
  readonly factorId: string;
  readonly qrCode: string;
  readonly secret: string;
};

function errorMessage(error: { message?: string } | null): string {
  return error?.message?.slice(0, 160) ?? "The authenticator request failed. Try again.";
}

export function MfaPanel({ initialFactors }: { readonly initialFactors: readonly Factor[] }) {
  const router = useRouter();
  const [factors, setFactors] = useState<readonly Factor[]>(initialFactors);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function refreshFactors() {
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.auth.mfa.listFactors();
    const totp = (data?.totp ?? []) as Array<{
      id: string;
      status: string;
      friendly_name?: string | null;
      created_at: string;
    }>;
    setFactors(
      totp
        .filter((factor) => factor.status === "verified")
        .map((factor) => ({
          id: factor.id,
          friendly_name: factor.friendly_name ?? null,
          created_at: factor.created_at,
        })),
    );
  }

  async function startEnrollment() {
    setError(null);
    setNotice(null);
    setPending(true);
    const supabase = getSupabaseBrowserClient();

    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.status === "unverified") {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "1kDaily",
    });
    setPending(false);

    if (error || !data?.totp) {
      setError(errorMessage(error));
      return;
    }

    setEnrollment({
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    });
  }

  async function confirmEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the six-digit code.");
      return;
    }

    setError(null);
    setPending(true);
    const supabase = getSupabaseBrowserClient();
    const challenge = await supabase.auth.mfa.challenge({ factorId: enrollment.factorId });
    if (challenge.error || !challenge.data) {
      setPending(false);
      setError(errorMessage(challenge.error));
      return;
    }

    const verified = await supabase.auth.mfa.verify({
      factorId: enrollment.factorId,
      challengeId: challenge.data.id,
      code,
    });
    setPending(false);

    if (verified.error) {
      setError(errorMessage(verified.error));
      return;
    }

    setEnrollment(null);
    setCode("");
    setNotice("Two-factor authentication is enabled.");
    await refreshFactors();
    router.refresh();
  }

  async function removeFactor(factorId: string) {
    if (!window.confirm("Remove this authenticator? You will no longer be asked for a code at sign-in.")) {
      return;
    }
    setError(null);
    setNotice(null);
    setPending(true);
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setPending(false);
    if (error) {
      setError(errorMessage(error));
      return;
    }
    setNotice("Authenticator removed.");
    await refreshFactors();
    router.refresh();
  }

  if (factors.length > 0 && !enrollment) {
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50 p-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
          <p className="text-[0.6875rem] leading-relaxed text-brand-800">
            Enabled. Sign-in now asks for a code from your authenticator app after your password.
          </p>
        </div>
        {notice ? <p className="text-[0.6875rem] text-brand-700">{notice}</p> : null}
        {error ? <p className="text-[0.6875rem] text-danger-700">{error}</p> : null}
        <ul className="space-y-2">
          {factors.map((factor) => (
            <li
              key={factor.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2"
            >
              <div>
                <p className="text-[0.75rem] font-medium text-ink-900">
                  {factor.friendly_name ?? "Authenticator app"}
                </p>
                <p className="text-[0.625rem] text-subtle">
                  Added {new Date(factor.created_at).toLocaleDateString("en-NG")}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={() => void removeFactor(factor.id)}
              >
                <Trash2 className="size-3.5" aria-hidden />
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <p className="text-[0.625rem] leading-relaxed text-subtle">
          Keep a recovery path: if you lose this device, contact support to verify your identity
          before access is restored.
        </p>
      </div>
    );
  }

  if (enrollment) {
    return (
      <div className="space-y-3">
        <p className="text-[0.6875rem] leading-relaxed text-muted">
          Scan this code with Google Authenticator, Authy, 1Password or another TOTP app, then enter
          the six-digit code it shows.
        </p>
        <div className="flex flex-wrap items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={enrollment.qrCode}
            alt="Authenticator QR code"
            className="size-36 rounded-lg border border-line bg-white p-1"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[0.625rem] font-medium text-muted">Can’t scan it? Enter this key:</p>
            <code className="mt-1 block select-all break-all rounded-lg bg-canvas px-2.5 py-2 font-mono text-[0.6875rem] text-ink-900 ring-1 ring-line">
              {enrollment.secret}
            </code>
          </div>
        </div>

        <form onSubmit={confirmEnrollment} className="space-y-3">
          <TextField
            id="totp_code"
            label="Six-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
          />
          {error ? <p className="text-[0.6875rem] text-danger-700">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant="primary" disabled={pending}>
              {pending ? "Checking…" : "Verify and enable"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => setEnrollment(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 rounded-xl bg-canvas p-3.5">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
        <p className="text-[0.6875rem] leading-relaxed text-muted">
          Use an authenticator app as a second factor. Your password alone will no longer be enough.
        </p>
      </div>
      {error ? <p className="text-[0.6875rem] text-danger-700">{error}</p> : null}
      {notice ? <p className="text-[0.6875rem] text-brand-700">{notice}</p> : null}
      <Button type="button" size="sm" variant="primary" disabled={pending} onClick={() => void startEnrollment()}>
        {pending ? "Preparing…" : "Enable authenticator"}
      </Button>
    </div>
  );
}
