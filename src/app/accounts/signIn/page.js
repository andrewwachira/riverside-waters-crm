"use client"
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { signIn } from "next-auth/react";
import { login, getLoginDefaults } from "@/actions/server";
import { Icon, fadeUp } from "@/components/ui";

// Why a Google sign-in was refused (set by the signIn callback in src/auth)
const GOOGLE_ERRORS = {
  GoogleDisabled: "Google sign-in is turned off. Please sign in with your email and password.",
  GoogleNotRegistered: "No admin account uses this Google email. Sign up with email and password first, then you can use Google.",
  GoogleNoEmail: "Google did not share a verified email address for this account.",
  GoogleFailed: "Google sign-in failed. Please try again.",
  AccessDenied: "Access denied.",
};

const HIGHLIGHTS = [
  { icon: "users", text: "Clients and their purification systems" },
  { icon: "filter", text: "Filter changes and when the next one is due" },
  { icon: "chat", text: "SMS reminders before a filter expires" },
];

// The dashboard page the middleware sent us from (only same-site dashboard paths)
const afterSignIn = () => {
  const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl");
  return callbackUrl && /^\/dashboard(\/|\?|$)/.test(callbackUrl) ? callbackUrl : "/dashboard";
};

const inputClass = (hasError) => `w-full rounded-xl border bg-white py-3 text-black outline-none transition placeholder:text-body/60 focus:ring-2 ${hasError
  ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20"
  : "border-stroke focus:border-primary focus:ring-primary/20"}`;

const Spinner = () => <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;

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

  const brand = fadeUp(0), form = fadeUp(1);

  return (
    <main className="grid min-h-screen bg-whiten text-body lg:grid-cols-2">
      {/* Brand panel (large screens) */}
      <section className="relative hidden overflow-hidden bg-primary p-12 text-white lg:flex lg:flex-col lg:justify-center xl:p-20">
        <div className="absolute inset-0 bg-[url('/images/pattern2.png')] bg-cover" aria-hidden="true" />
        <div style={brand.style} className={`${brand.className} relative max-w-md`}>
          <p className="text-sm font-medium text-white/80">Riverside Water</p>
          <h1 className="mt-2 text-4xl font-bold leading-tight">Client Management System</h1>
          <ul className="mt-10 space-y-5">
            {HIGHLIGHTS.map((h) => (
              <li key={h.text} className="flex items-center gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon name={h.icon} /></span>
                <span>{h.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Form */}
      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div style={form.style} className={`${form.className} w-full max-w-md`}>
          <Link href="/" className="mx-auto mb-6 block w-fit rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <Image src="/images/riverside-water-logo.png" alt="Riverside Water home" width={176} height={110} className="h-auto w-44" priority />
          </Link>

          <div className="rounded-2xl border border-stroke bg-white p-6 shadow-default sm:p-8">
            <h2 className="text-2xl font-bold text-black">Sign in</h2>
            <p className="mt-1 text-sm">Use your admin account to continue.</p>

            {error && (
              <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                <Icon name="alert" className="h-5 w-5 shrink-0" /><span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit(handleSignIn)} noValidate className="mt-6 space-y-5">
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-medium text-black">Email</label>
                <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="name@example.com"
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined}
                  className={`${inputClass(errors.email)} px-4`}
                  {...register("email", {
                    required: "Enter your email",
                    pattern: { value: /^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/, message: "Enter a valid email address" },
                  })} />
                {errors.email && <p id="email-error" className="mt-1.5 text-sm text-rose-600">{errors.email.message}</p>}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                  <label htmlFor="password" className="font-medium text-black">Password</label>
                  <Link href="/accounts/forgot-password" className="font-medium text-primary hover:underline">Forgot password?</Link>
                </div>
                <div className="relative">
                  <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Your password"
                    aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-error" : undefined}
                    className={`${inputClass(errors.password)} pl-4 pr-18`}
                    {...register("password", { required: "Enter your password" })} />
                  <button type="button" onClick={() => setShowPassword((s) => !s)} aria-pressed={showPassword} aria-label="Show password"
                    className="absolute inset-y-1 right-1 rounded-lg px-3 text-sm font-medium transition hover:bg-gray-2 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {errors.password && <p id="password-error" className="mt-1.5 text-sm text-rose-600">{errors.password.message}</p>}
              </div>

              <button type="submit" disabled={!!busy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-medium text-white transition hover:bg-opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70">
                {busy === "email" ? <><Spinner />Signing in...</> : "Sign in"}
              </button>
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
          </div>

          <p className="mt-6 text-center text-sm">
            Need an admin account? <Link href="/accounts/signUp" className="font-medium text-primary hover:underline">Sign up</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
