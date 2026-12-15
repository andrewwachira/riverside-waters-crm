"use client";
// The visit team signs in with their phone number (or email) and a 6-digit code texted to them.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { requestCode, verifyCode } from "@/actions/team";
import { ErrorNotice, Field, SubmitButton, linkClass } from "@/components/Accounts/AuthShell";
import TeamShell from "./TeamShell";

const NO_CONNECTION = "We couldn't reach the server. Check your data or Wi-Fi and try again.";

export default function TeamSignIn() {
    const [login, setLogin] = useState("");
    const [code, setCode] = useState("");
    const [step, setStep] = useState("login"); // "login" | "code"
    const [sentTo, setSentTo] = useState("");
    const [wait, setWait] = useState(0);       // seconds before another code can be asked for
    const [busy, setBusy] = useState(null);    // "send" | "check"
    const [error, setError] = useState("");
    const codeBox = useRef(null);

    useEffect(() => {
        if (!wait) return;
        const t = setTimeout(() => setWait((w) => w - 1), 1000);
        return () => clearTimeout(t);
    }, [wait]);
    useEffect(() => { if (step === "code") codeBox.current?.focus(); }, [step]);

    const send = async (e) => {
        e?.preventDefault();
        if (busy) return;
        if (!login.trim()) { setError("Enter your phone number or email."); return; }
        setBusy("send");
        setError("");
        const res = await requestCode({ login }).catch(() => ({ error: NO_CONNECTION }));
        setBusy(null);
        if (res.error) { setError(res.error); return; }
        setSentTo(res.sentTo || "");
        setStep("code");
        setCode("");
        setWait(60);
    };

    const check = async (e) => {
        e.preventDefault();
        if (busy) return;
        if (code.length !== 6) { setError("Enter all 6 digits of the code."); return; }
        setBusy("check");
        setError("");
        const res = await verifyCode({ login, code }).catch(() => ({ error: NO_CONNECTION }));
        if (res.error) { setBusy(null); setError(res.error); return; }
        window.location.assign("/team"); // stays busy until the visits open
    };

    const back = () => { setStep("login"); setError(""); };

    return step === "login" ? (
        <TeamShell title="Team sign-in" subtitle="See your visits. We'll text you a code; no password needed."
            footer={<>New to the team? <Link href="/team/join" className={linkClass}>Ask to join</Link>
                <span className="mt-2 block">Office staff? <Link href="/accounts/signIn" className={linkClass}>Admin sign-in</Link></span></>}>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <form onSubmit={send} noValidate className="mt-6 space-y-5">
                <Field id="team-login" label="Phone number or email" autoComplete="username" inputMode="email" placeholder="0712 345 678"
                    value={login} onChange={(e) => setLogin(e.target.value)} autoFocus />
                <SubmitButton busy={busy === "send"} busyText="Sending...">Send me a code</SubmitButton>
            </form>
        </TeamShell>
    ) : (
        <TeamShell title="Enter your code" subtitle={`${sentTo ? `We sent a 6-digit code in ${sentTo}.` : "If you're on the visit team, a 6-digit code is on its way."} It works for 10 minutes.`}
            footer={<>Can&apos;t get a code? Call the office.</>}>
            {error && <ErrorNotice>{error}</ErrorNotice>}
            <form onSubmit={check} noValidate className="mt-6 space-y-5">
                <Field id="team-code" label="Code" action={<button type="button" onClick={back} className={linkClass}>Change number</button>}
                    inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className="px-4 text-center text-2xl tracking-[0.4em]"
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} field={{ ref: codeBox }} />
                <SubmitButton busy={busy === "check"} busyText="Signing in...">Sign in</SubmitButton>
            </form>
            <p className="mt-5 text-center text-sm">
                {wait > 0 ? `You can ask for a new code in ${wait}s` : <button type="button" onClick={send} disabled={!!busy} className={linkClass}>Send a new code</button>}
            </p>
        </TeamShell>
    );
}
