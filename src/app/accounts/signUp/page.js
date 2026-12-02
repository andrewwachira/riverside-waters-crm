"use client"
import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { createUser, getLoginDefaults } from "@/actions/server";
import { validateKenyanPhone } from "@/lib/utils/phone";
import AuthShell, { ErrorNotice, Field, PasswordField, Spinner, SubmitButton, emailRules, linkClass } from "@/components/Accounts/AuthShell";

const DEFAULT_ADMIN_LIMIT = 2; // the same default the server uses when Settings has none

export default function SignUp() {
  const { register, handleSubmit, getValues, formState: { errors } } = useForm();
  const [places, setPlaces] = useState("loading"); // "loading" | "open" | "full" (the admin limit in Settings)
  const [created, setCreated] = useState(null);    // message when the account exists but sign-in didn't follow
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    // If the limit can't be read the form is shown anyway; the server checks it again
    getLoginDefaults()
      .then((res) => setPlaces(res?.status === 200 && res.users >= (res.system?.adminAccounts ?? DEFAULT_ADMIN_LIMIT) ? "full" : "open"))
      .catch(() => setPlaces("open"));
  }, []);

  const handleSignUp = async ({ name, email, phoneNumber, password }) => {
    setBusy(true);
    setError(null);
    try {
      const result = await createUser(name, email, phoneNumber, password);
      if (result.status === 201 && result.signedIn) {
        // A full page load, so the whole app picks up the new session
        window.location.assign("/dashboard");
        return; // stays busy until the dashboard opens
      }
      if (result.status === 201) setCreated(result.message);
      else setError(result.message);
    } catch (err) {
      setError("We couldn't reach the server. Check your connection and try again.");
    }
    setBusy(false);
  };

  const footer = <>Already have an account? <Link href="/accounts/signIn" className={linkClass}>Sign in</Link></>;

  if (created) {
    return (
      <AuthShell title="Account created" footer={footer}>
        <p role="status" className="mt-5 text-sm">{created}</p>
      </AuthShell>
    );
  }

  if (places === "full") {
    return (
      <AuthShell title="Sign-up is closed" footer={footer}>
        <p role="status" className="mt-5 text-sm">All the admin accounts are taken. Ask the root admin to raise the limit in Settings, then open this page again.</p>
      </AuthShell>
    );
  }

  const toggleShow = () => setShow((s) => !s);
  return (
    <AuthShell title="Create an admin account" subtitle="For Riverside Water staff." footer={footer}>
      {places === "loading" ? (
        <div role="status" className="flex items-center justify-center gap-3 py-16 text-sm"><Spinner />Checking for a free account...</div>
      ) : (
        <>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <form onSubmit={handleSubmit(handleSignUp)} noValidate className="mt-6 space-y-5">
            <Field id="name" label="Full name" type="text" autoComplete="name" error={errors.name}
              field={register("name", { validate: (v) => !!v?.trim() || "Enter your name" })} />
            <Field id="phoneNumber" label="Phone number" type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" error={errors.phoneNumber}
              field={register("phoneNumber", { required: "Enter your phone number", validate: validateKenyanPhone })} />
            <Field id="email" label="Email" type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" error={errors.email}
              field={register("email", emailRules)} />
            <PasswordField id="password" label="Password" autoComplete="new-password" placeholder="At least 6 characters" show={show} onToggle={toggleShow} error={errors.password}
              field={register("password", { required: "Enter a password", minLength: { value: 6, message: "Use at least 6 characters" } })} />
            <PasswordField id="confirmPassword" label="Type it again" autoComplete="new-password" show={show} onToggle={toggleShow} error={errors.confirmPassword}
              field={register("confirmPassword", { required: "Type the password again", validate: (v) => v === getValues("password") || "The two passwords don't match" })} />
            <SubmitButton busy={busy} busyText="Creating your account...">Create account</SubmitButton>
          </form>
        </>
      )}
    </AuthShell>
  );
}
