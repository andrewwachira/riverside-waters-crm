"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { sendResetLink } from "@/actions/server";
import { Icon } from "@/components/ui";
import AuthShell, { ErrorNotice, Field, SubmitButton, emailRules, linkClass } from "@/components/Accounts/AuthShell";

function ForgotPassword() {
  const { handleSubmit, register, formState: { errors } } = useForm();
  const [sentTo, setSentTo] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleForgotPassword = async ({ email }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await sendResetLink(email);
      if (res.status === 200) setSentTo(email.trim());
      else setError(res.message);
    } catch (err) {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const backToSignIn = <Link href="/accounts/signIn" className={linkClass}>Back to sign in</Link>;

  if (sentTo) {
    // Worded the same whether or not the email has an account, so it can't be used to find admin emails
    return (
      <AuthShell title="Check your email" footer={backToSignIn}>
        <div role="status" data-notice="sent" className="mt-5 flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600"><Icon name="check" /></span>
          <div className="min-w-0 text-sm">
            <p>If an admin account uses <span className="break-all font-medium text-black">{sentTo}</span>, we&apos;ve sent it a link to set a new password.</p>
            <p className="mt-3">The link works for 30 minutes. If the email isn&apos;t there in a few minutes, check your spam folder.</p>
          </div>
        </div>
        <button type="button" onClick={() => setSentTo(null)}
          className="mt-6 h-12 w-full rounded-xl border border-stroke bg-white font-medium text-black transition hover:bg-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          Try again or use another email
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your admin email and we'll send you a link to set a new one." footer={backToSignIn}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <form onSubmit={handleSubmit(handleForgotPassword)} noValidate className="mt-6 space-y-5">
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete="email" placeholder="name@example.com"
          error={errors.email} field={register("email", emailRules)} />
        <SubmitButton busy={loading} busyText="Sending...">Send reset link</SubmitButton>
      </form>
    </AuthShell>
  );
}

export default ForgotPassword;
