"use client";
// Asking to join the visit team. Nothing is texted here: the office approves the request in Settings,
// then the person signs in with a code texted to the number given.
import { useState } from "react";
import Link from "next/link";
import { requestToJoin } from "@/actions/team";
import { ErrorNotice, Field, SubmitButton, linkClass } from "@/components/Accounts/AuthShell";
import { Icon } from "@/components/ui";
import TeamShell from "./TeamShell";

export default function TeamJoin() {
    const [form, setForm] = useState({ name: "", phoneNumber: "", email: "" });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState("");
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

    const submit = async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        const res = await requestToJoin(form).catch(() => ({ error: "We couldn't reach the server. Check your data or Wi-Fi and try again." }));
        setBusy(false);
        if (res.error) setError(res.error);
        else setDone(res.message);
    };

    const footer = <>Already on the team? <Link href="/team/sign-in" className={linkClass}>Sign in</Link></>;
    if (done) return (
        <TeamShell title="Request sent" footer={footer}>
            <div role="status" className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <Icon name="check" className="h-5 w-5 shrink-0" /><span>{done}</span>
            </div>
        </TeamShell>
    );

    return (
        <TeamShell title="Join the visit team" subtitle="For technicians who go on site visits. The office approves each request." footer={footer}>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <form onSubmit={submit} noValidate className="mt-6 space-y-5">
                <Field id="join-name" label="Your name" autoComplete="name" placeholder="First and last name" value={form.name} onChange={set("name")} autoFocus />
                <Field id="join-phone" label="Phone number" type="tel" autoComplete="tel" inputMode="tel" placeholder="0712 345 678" value={form.phoneNumber} onChange={set("phoneNumber")} />
                <Field id="join-email" label={<>Email <span className="font-normal text-body">(optional)</span></>} type="email" autoComplete="email" inputMode="email" placeholder="name@example.com" value={form.email} onChange={set("email")} />
                <p className="text-sm">You&apos;ll sign in with a code texted to this phone.</p>
                <SubmitButton busy={busy} busyText="Sending...">Ask to join</SubmitButton>
            </form>
        </TeamShell>
    );
}
