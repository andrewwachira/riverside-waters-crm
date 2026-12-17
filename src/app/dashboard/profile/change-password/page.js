"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import { changePassword } from "@/actions/server";

const inputClass = (error) =>
  `w-full rounded border bg-gray py-3 pl-4.5 pr-18 text-black focus:border-primary focus-visible:outline-none dark:bg-meta-4 dark:text-white dark:focus:border-primary ${
    error ? "border-rose-500" : "border-stroke dark:border-strokedark"
  }`;

function PasswordInput({ id, label, error, field, show, onToggle, autoComplete, hint }) {
  return (
    <div className="mb-5.5">
      <label className="mb-3 block text-sm font-medium text-black dark:text-white" htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined} className={inputClass(error)} {...field} />
        <button type="button" onClick={onToggle} aria-pressed={show} aria-label={show ? "Hide passwords" : "Show passwords"}
          className="absolute inset-y-1 right-1 rounded px-3 text-sm font-medium hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {error ? <p id={`${id}-error`} className="mt-1.5 text-sm text-rose-500">{error.message}</p>
        : hint && <p className="mt-1.5 text-sm">{hint}</p>}
    </div>
  );
}

function ChangePassword() {
  const router = useRouter();
  const { update } = useSession();
  const { register, handleSubmit, getValues, setError, formState: { errors } } = useForm();
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const toggleShow = () => setShow((s) => !s);

  const save = async ({ currentPassword, newPassword }) => {
    setSaving(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (res.status === 200) {
        toast.success(res.message, { duration: 5000 });
        if (!res.staySignedIn) {
          await signOut({ callbackUrl: "/accounts/signIn" });
          return;
        }
        await update(); // pick up this device's fresh session
        router.push("/dashboard/profile");
        router.refresh();
        return;
      }
      if (res.field) setError(res.field, { message: res.message }, { shouldFocus: true });
      else toast.error(res.message);
    } catch {
      toast.error("We couldn't reach the server. Check your connection and try again.");
    }
    setSaving(false);
  };

  return (
    <div className="mx-auto max-w-270">
      <Breadcrumb pageName={"profile"} additonalRoute={"change-password"} />
      <div className="max-w-xl rounded-sm border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
        <div className="border-b border-stroke px-7 py-4 dark:border-strokedark">
          <h3 className="font-medium text-black dark:text-white">Change password</h3>
        </div>
        <form onSubmit={handleSubmit(save)} noValidate className="p-7">
          <PasswordInput id="currentPassword" label="Current password" autoComplete="current-password" show={show} onToggle={toggleShow}
            error={errors.currentPassword} field={register("currentPassword", { required: "Enter your current password" })} />
          <PasswordInput id="newPassword" label="New password" autoComplete="new-password" show={show} onToggle={toggleShow}
            hint="At least 6 characters." error={errors.newPassword}
            field={register("newPassword", { required: "Enter a new password", minLength: { value: 6, message: "Use at least 6 characters" } })} />
          <PasswordInput id="confirmPassword" label="Type the new password again" autoComplete="new-password" show={show} onToggle={toggleShow}
            error={errors.confirmPassword}
            field={register("confirmPassword", { required: "Type the new password again", validate: (v) => v === getValues("newPassword") || "The two passwords don't match" })} />

          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Link href="/accounts/forgot-password" className="text-sm text-primary hover:underline">Forgot your current password?</Link>
            <div className="flex justify-end gap-4.5">
              <Link href="/dashboard/profile" className="flex justify-center rounded border border-stroke px-6 py-2 font-medium text-black hover:shadow-1 dark:border-strokedark dark:text-white">
                Cancel
              </Link>
              <button type="submit" disabled={saving} className="flex justify-center rounded bg-primary px-6 py-2 font-medium text-gray hover:bg-opacity-90 disabled:opacity-60">
                {saving ? "Saving..." : "Save password"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ChangePassword;
