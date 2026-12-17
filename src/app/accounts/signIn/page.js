"use client"
import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { signIn } from "next-auth/react";
import { login, getLoginDefaults } from "@/actions/server";
import AuthShell, { ErrorNotice, Field, PasswordField, Spinner, SubmitButton, emailRules, linkClass } from "@/components/Accounts/AuthShell";

// Why a Google sign-in was refused (set by the signIn callback in src/auth)
const GOOGLE_ERRORS = {
  GoogleDisabled: "Google sign-in is turned off. Please sign in with your email and password.",
  GoogleNotRegistered: "No admin account uses this Google email. Sign up with email and password first, then you can use Google.",
  GoogleNoEmail: "Google did not share a verified email address for this account.",
  GoogleFailed: "Google sign-in failed. Please try again.",
  AccessDenied: "Access denied.",
  // Not a Google error: set by the dashboard header when the session was ended elsewhere
  SessionEnded: "You were signed out. If your password was changed, sign in with the new one.",
};

// The dashboard page the middleware sent us from (only same-site dashboard paths)
const afterSignIn = () => {
  const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl");
  return callbackUrl && /^\/dashboard(\/|\?|$)/.test(callbackUrl) ? callbackUrl : "/dashboard";
};

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
    <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z" />
  </svg>
);

export default function SignIn() {
  const { register, handleSubmit, formState: { errors } } = useForm();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // "email" | "google" while signing in
  const [showPassword, setShowPassword] = useState(false);
  const [google, setGoogle] = useState("loading"); // "loading" | "on" | "off" (the Settings toggle)

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) setError(GOOGLE_ERRORS[code] || "Sign-in failed. Please try again.");

    // If the setting can't be read the Google button stays hidden; email and password still work
    getLoginDefaults()
      .then((res) => setGoogle(res?.status === 200 && res.system?.googleSignIn ? "on" : "off"))
      .catch(() => setGoogle("off"));

    // Coming back from Google with the browser's Back button restores this page as it was left
    const onPageShow = (e) => { if (e.persisted) setBusy(null); };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const handleSignIn = async ({ email, password }) => {
    setBusy("email");
    setError(null);
    try {
      const result = await login(email, password);
      if (result.status === 200) {
        // A full page load, so the whole app picks up the new session
        window.location.assign(afterSignIn());
        return; // stays busy until the dashboard opens
      }
      setError(result.message);
    } catch (err) {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
    setBusy(null);
  };

  const handleGoogleSignIn = async () => {
    setBusy("google");
    setError(null);
    try {
      // Must redirect: with redirect:false next-auth only fetches Google's address and never goes there
      await signIn("google", { redirectTo: afterSignIn() });
    } catch (err) {
      setError(GOOGLE_ERRORS.GoogleFailed);
      setBusy(null);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Use your admin account to continue."
      footer={<>Need an admin account? <Link href="/accounts/signUp" className={linkClass}>Sign up</Link>
        <span className="mt-2 block">On the visit team? <Link href="/team/sign-in" className={linkClass}>Team sign-in</Link> · <Link href="/team/join" className={linkClass}>Join the team</Link></span></>}>
      {error && <ErrorNotice>{error}</ErrorNotice>}

      <form onSubmit={handleSubmit(handleSignIn)} noValidate className="mt-6 space-y-5">
        <Field id="email" label="Email" type="email" inputMode="email" autoComplete="email" placeholder="name@example.com"
          error={errors.email} field={register("email", emailRules)} />
        <PasswordField id="password" label="Password" autoComplete="current-password" placeholder="Your password"
          show={showPassword} onToggle={() => setShowPassword((s) => !s)}
          action={<Link href="/accounts/forgot-password" className={linkClass}>Forgot password?</Link>}
          error={errors.password} field={register("password", { required: "Enter your password" })} />
        <SubmitButton busy={busy === "email"} busyText="Signing in..." disabled={!!busy}>Sign in</SubmitButton>
      </form>

      {google !== "off" && (
        <>
          <div className="my-5 flex items-center gap-3 text-sm"><span className="h-px flex-1 bg-stroke" />or<span className="h-px flex-1 bg-stroke" /></div>
          {/* Shown (disabled) while the setting loads, so the page doesn't jump */}
          <button type="button" onClick={handleGoogleSignIn} disabled={!!busy || google === "loading"}
            className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-stroke bg-white font-medium text-black transition hover:bg-gray-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60">
            {busy === "google" ? <><Spinner />Opening Google...</> : <><GoogleLogo />Continue with Google</>}
          </button>
        </>
      )}
    </AuthShell>
  );
}
