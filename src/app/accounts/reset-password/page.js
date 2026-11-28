"use client";
import { useForm } from 'react-hook-form';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { resetPassword } from '@/actions/server';

// Reached from the link in the password reset email: /accounts/reset-password?token=...
function ResetPassword() {
    const { handleSubmit, register, getValues, formState: { errors } } = useForm();
    const [token, setToken] = useState(null);
    const [tokenChecked, setTokenChecked] = useState(false);
    const [message, setMessage] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);

    // Read the token from the URL on the client (avoids a Suspense boundary for useSearchParams)
    useEffect(() => {
        setToken(new URLSearchParams(window.location.search).get("token"));
        setTokenChecked(true);
    }, []);

    const handleReset = async ({ password }) => {
        setLoading(true);
        setMessage(null);
        setError(null);
        try {
            const res = await resetPassword(token, password);
            if (res.status === 200) setMessage(res.message);
            else setError(res.message);
        } catch (err) {
            setError("Something went wrong while resetting your password. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const inputClass = (hasError) =>
        `w-full rounded-lg border border-stroke bg-transparent py-4 pl-6 pr-10 text-black outline-none focus:border-primary focus-visible:shadow-none dark:border-form-strokedark dark:bg-form-input dark:text-white dark:focus:border-primary ${hasError ? "border-rose-600" : ""}`;

    return (
        <main className="flex min-h-screen flex-col justify-between p-8">
            <h1 className="text-5xl p-3 text-center text-blue-500">Riverside Water</h1>
            <Link className="mb-5.5 inline-block mx-auto" href="/">
                <Image src={"/images/riverside-water-logo.png"} alt="Logo" width={176} height={32} />
            </Link>
            <div className="rounded-lg w-full md:w-1/2 m-auto border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
                <div className="w-full p-4 sm:p-12.5 xl:p-17.5">
                    <h2 className="mb-9 text-2xl font-bold text-black sm:text-title-xl2">Reset Password</h2>

                    {message && (
                        <div className="w-fit border border-green-600 rounded-md m-auto my-3 bg-green-200 p-3 text-green-800">
                            {message}{" "}
                            <Link href="/accounts/signIn" className="font-medium underline">Go to sign in</Link>
                        </div>
                    )}
                    {error && <div className="w-fit border border-rose-600 rounded-md m-auto my-3 bg-rose-200 p-3 text-rose-800">{error}</div>}

                    {tokenChecked && !token ? (
                        <div className="w-fit border border-rose-600 rounded-md m-auto my-3 bg-rose-200 p-3 text-rose-800">
                            This reset link is incomplete. Please use the link from your email, or{" "}
                            <Link href="/accounts/forgot-password" className="font-medium underline">request a new one</Link>.
                        </div>
                    ) : !message && (
                        <form onSubmit={handleSubmit(handleReset)}>
                            <div className="mb-4">
                                <label className="mb-2.5 block font-medium text-black">New password</label>
                                <input
                                    type="password"
                                    placeholder="6+ Characters"
                                    autoComplete="new-password"
                                    {...register("password", { required: "Please enter a new password", minLength: { value: 6, message: "Password must be at least 6 characters" } })}
                                    className={inputClass(errors.password)}
                                />
                                {errors.password && <div className="text-rose-500">{errors.password.message}</div>}
                            </div>
                            <div className="mb-6">
                                <label className="mb-2.5 block font-medium text-black">Confirm new password</label>
                                <input
                                    type="password"
                                    placeholder="Type the password again"
                                    autoComplete="new-password"
                                    {...register("confirmPassword", { required: "Please confirm your new password", validate: (value) => value === getValues("password") || "Passwords do not match" })}
                                    className={inputClass(errors.confirmPassword)}
                                />
                                {errors.confirmPassword && <div className="text-rose-500">{errors.confirmPassword.message}</div>}
                            </div>
                            <button type="submit" disabled={loading || !token} className="mb-5 w-full cursor-pointer rounded-lg border bg-blue-500 p-4 text-white hover:bg-opacity-90 disabled:cursor-not-allowed disabled:opacity-60">
                                {loading ? "Saving..." : "Set new password"}
                            </button>
                        </form>
                    )}

                    <p className="text-center">
                        <Link href="/accounts/signIn" className="text-primary">Back to sign in</Link>
                    </p>
                </div>
            </div>
        </main>
    );
}

export default ResetPassword;
