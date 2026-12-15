// The look shared by the account pages (sign in, forgot password, set a new password):
// a brand panel on large screens, and the logo with one card beside it. No hooks.
// The team pages (/team) use it too, with their own heading and highlights.
import Image from "next/image";
import Link from "next/link";
import { Icon, fadeUp } from "@/components/ui";

const HIGHLIGHTS = [
  { icon: "users", text: "Clients and their purification systems" },
  { icon: "filter", text: "Filter changes and when the next one is due" },
  { icon: "chat", text: "SMS reminders before a filter expires" },
];

export default function AuthShell({ title, subtitle, footer, children, heading = "Client Management System", highlights = HIGHLIGHTS }) {
  const brand = fadeUp(0), card = fadeUp(1);
  return (
    <main className="grid min-h-screen bg-whiten text-body lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-primary p-12 text-white lg:flex lg:flex-col lg:justify-center xl:p-20">
        <div className="absolute inset-0 bg-[url('/images/pattern2.png')] bg-cover" aria-hidden="true" />
        <div style={brand.style} className={`${brand.className} relative max-w-md`}>
          <p className="text-sm font-medium text-white/80">Riverside Water</p>
          <p className="mt-2 text-4xl font-bold leading-tight">{heading}</p>
          <ul className="mt-10 space-y-5">
            {highlights.map((h) => (
              <li key={h.text} className="flex items-center gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon name={h.icon} /></span>
                <span>{h.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div style={card.style} className={`${card.className} w-full max-w-md`}>
          <Link href="/" className="mx-auto mb-6 block w-fit rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <Image src="/images/riverside-water-logo.png" alt="Riverside Water home" width={176} height={120} className="h-auto w-44" priority />
          </Link>
          <div className="rounded-2xl border border-stroke bg-white p-6 shadow-default sm:p-8">
            <h1 className="text-2xl font-bold text-black">{title}</h1>
            {subtitle && <p className="mt-1 text-sm">{subtitle}</p>}
            {children}
          </div>
          {footer && <p className="mt-6 text-center text-sm">{footer}</p>}
        </div>
      </section>
    </main>
  );
}

export const linkClass = "font-medium text-primary hover:underline";

const inputClass = (hasError) => `w-full rounded-xl border bg-white py-3 text-black outline-none transition placeholder:text-body/60 focus:ring-2 ${hasError
  ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20"
  : "border-stroke focus:border-primary focus:ring-primary/20"}`;

export const Spinner = () => <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;

export function ErrorNotice({ children }) {
  return (
    <div role="alert" data-notice="error" className="mt-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
      <Icon name="alert" className="h-5 w-5 shrink-0" /><span>{children}</span>
    </div>
  );
}

export function SubmitButton({ busy, busyText, disabled, children }) {
  return (
    <button type="submit" disabled={busy || disabled}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-medium text-white transition hover:bg-opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70">
      {busy ? <><Spinner />{busyText}</> : children}
    </button>
  );
}

/** A labelled input with its error. `field` is what react-hook-form's register() returns; `action` sits beside the label */
export function Field({ id, label, error, action, field, className = "px-4", children, ...input }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium text-black">{label}</label>{action}
      </div>
      <div className="relative">
        <input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
          className={`${inputClass(error)} ${className}`} {...input} {...field} />
        {children}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-rose-600">{error.message}</p>}
    </div>
  );
}

/** A password Field with a Show / Hide button */
export function PasswordField({ show, onToggle, ...props }) {
  return (
    <Field {...props} type={show ? "text" : "password"} className="pl-4 pr-18">
      <button type="button" onClick={onToggle} aria-pressed={show} aria-label="Show password"
        className="absolute inset-y-1 right-1 rounded-lg px-3 text-sm font-medium transition hover:bg-gray-2 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {show ? "Hide" : "Show"}
      </button>
    </Field>
  );
}

/** The email field's rules, the same on every account page */
export const emailRules = {
  required: "Enter your email",
  pattern: { value: /^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/, message: "Enter a valid email address" },
};
