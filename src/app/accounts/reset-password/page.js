"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { resetPassword } from "@/actions/server";
import { Icon } from "@/components/ui";
import AuthShell, { ErrorNotice, PasswordField, SubmitButton, linkClass } from "@/components/Accounts/AuthShell";

const buttonLink = "mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-primary font-medium text-white transition hover:bg-opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

// Reached from the link in the password reset email: /accounts/reset-password?token=...
function ResetPassword() {
  const { handleSubmit, register, getValues, formState: { errors } } = useForm();
  const [token, setToken] = useState(undefined); // undefined until read from the address
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const [badLink, setBadLink] = useState(false);
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState(false);

  // Read the token from the URL on the client (avoids a Suspense boundary for useSearchParams)
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get("token")); }, []);

  const handleReset = async ({ password }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await resetPassword(token, password);
      if (res.status === 200) setDone(true);
      else {
        setError(res.message);
        setBadLink(res.status === 400); // the link is invalid, already used or too old
      }
    } catch (err) {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const backToSignIn = <Link href="/accounts/signIn" className={linkClass}>Back to sign in</Link>;

  if (done) {
    return (
      <AuthShell title="Password changed">
        <div role="status" data-notice="done" className="mt-5 flex items-center gap-4 text-sm">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600"><Icon name="check" /></span>
          <p>You can now sign in with your new password.</p>
        </div>
        <Link href="/accounts/signIn" className={buttonLink}>Go to sign in</Link>
      </AuthShell>
    );
  }

  if (token === null || token === "" || badLink) {
    return (
      <AuthShell title="This link doesn't work" footer={backToSignIn}>
        <ErrorNotice>{error || "This reset link is incomplete. Open the link from your email again, or request a new one."}</ErrorNotice>
        <Link href="/accounts/forgot-password" className={buttonLink}>Request a new link</Link>
      </AuthShell>
    );
  }

  const toggleShow = () => setShow((s) => !s);
  return (
    <AuthShell title="Set a new password" subtitle="Use at least 6 characters." footer={backToSignIn}>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <form onSubmit={handleSubmit(handleReset)} noValidate className="mt-6 space-y-5">
        <PasswordField id="password" label="New password" autoComplete="new-password" show={show} onToggle={toggleShow} error={errors.password}
          field={register("password", { required: "Enter a new password", minLength: { value: 6, message: "Use at least 6 characters" } })} />
        <PasswordField id="confirmPassword" label="Type it again" autoComplete="new-password" show={show} onToggle={toggleShow} error={errors.confirmPassword}
          field={register("confirmPassword", { required: "Type the new password again", validate: (v) => v === getValues("password") || "The two passwords don't match" })} />
        <SubmitButton busy={loading} busyText="Saving..." disabled={!token}>Save new password</SubmitButton>
      </form>
    </AuthShell>
  );
}

export default ResetPassword;
