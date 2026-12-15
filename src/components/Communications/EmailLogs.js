"use client";
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getEmailLogs, resendEmail, sendTestEmail } from "@/actions/emails";
import { Panel } from "@/components/ui";

const control = "rounded-xl border border-stroke bg-white px-3 py-2 text-sm text-black outline-none transition focus:border-primary dark:border-strokedark dark:bg-boxdark dark:text-white";
const button = "rounded-xl border border-stroke px-4 py-2 text-sm font-medium transition hover:border-primary hover:text-primary disabled:opacity-50 dark:border-strokedark";
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Nairobi" });
const TYPES = { Reminders: "Reminder summary", PasswordReset: "Password reset", TechnicianCode: "Team sign-in code", TeamSchedule: "Team's visits for tomorrow", Test: "Test" };
const OFFLINE = { error: "The server could not be reached. Check your connection and try again." };

// Every email the app has sent, newest first: the office's reminder summaries and password resets
export default function EmailLogs() {
    const [data, setData] = useState(null); // null until loaded
    const [page, setPage] = useState(1);
    const [type, setType] = useState("");
    const [status, setStatus] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [openId, setOpenId] = useState(null);
    const [busy, setBusy] = useState("");   // "test" or the id being sent again

    const load = useCallback(async () => {
        setLoading(true);
        const res = await getEmailLogs({ page, type, status }).catch(() => OFFLINE);
        setError(res.error || "");
        if (!res.error) setData(res);
        setLoading(false);
    }, [page, type, status]);
    useEffect(() => { load(); }, [load]);

    const send = async (key, action) => {
        setBusy(key);
        const res = await action().catch(() => OFFLINE);
        setBusy("");
        if (res.error) toast.error(res.error); else toast.success("Email sent");
        load();
    };
    const filter = (setter) => (e) => { setter(e.target.value); setPage(1); };
    const logs = data?.logs || [];

    return (
        <Panel icon="send" title="Email log" count={data?.total}
            subtitle={data ? `Reminder summaries go to ${data.office}.${data.failed ? ` ${data.failed} email${data.failed === 1 ? "" : "s"} failed so far.` : ""}` : null}
            action={<button type="button" onClick={() => send("test", sendTestEmail)} disabled={!!busy || !data} className={button}>{busy === "test" ? "Sending..." : "Send a test to the office"}</button>}>

            <div className="mb-4 flex flex-wrap gap-2">
                <select aria-label="Kind of email" value={type} onChange={filter(setType)} className={control}>
                    <option value="">All emails</option>
                    {Object.entries(TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                <select aria-label="Sent or failed" value={status} onChange={filter(setStatus)} className={control}>
                    <option value="">Sent and failed</option><option>Sent</option><option>Failed</option>
                </select>
                <button type="button" onClick={load} disabled={loading} className={button}>{loading && data ? "Refreshing..." : "Refresh"}</button>
            </div>

            {error && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

            {!data ? (!error && <p className="p-6 text-center text-sm">Loading...</p>) : !logs.length ? (
                <p className="rounded-xl border border-dashed border-stroke p-6 text-center text-sm dark:border-strokedark">
                    {type || status ? "No emails match." : "No emails recorded yet. Emails sent before this log was added are not listed."}
                </p>
            ) : (
                <ul className="divide-y divide-stroke rounded-xl border border-stroke text-sm dark:divide-strokedark dark:border-strokedark">
                    {logs.map((l) => {
                        const open = openId === l._id;
                        return (
                            <li key={l._id} className="px-4 py-3">
                                <div className="flex items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="break-words font-medium text-black dark:text-white">{l.subject}</p>
                                        <p className="break-words">{when(l.createdAt)}, to {l.to}</p>
                                        <p className="text-xs">{TYPES[l.type]}{l.sentBy !== "System" ? `, sent by ${l.sentBy}` : ""}</p>
                                        {l.error && <p className="mt-1 break-words text-rose-600 dark:text-rose-400">{l.error}</p>}
                                    </div>
                                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${l.status === "Sent" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"}`}>{l.status}</span>
                                </div>
                                {l.text && (
                                    <div className="mt-2 flex flex-wrap gap-4 font-medium text-primary">
                                        <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : l._id)} className="hover:underline">{open ? "Hide email" : "Read email"}</button>
                                        {l.status === "Failed" && <button type="button" disabled={!!busy} onClick={() => send(l._id, () => resendEmail(l._id))} className="hover:underline disabled:opacity-50">{busy === l._id ? "Sending..." : "Send again"}</button>}
                                    </div>
                                )}
                                {open && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-gray-2 p-3 text-black dark:bg-meta-4 dark:text-white">{l.text}</p>}
                            </li>
                        );
                    })}
                </ul>
            )}

            {data?.pages > 1 && (
                <div className="mt-4 flex items-center justify-end gap-3 text-sm">
                    <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} className={button}>Previous</button>
                    <span>Page {page} of {data.pages}</span>
                    <button type="button" disabled={page >= data.pages || loading} onClick={() => setPage(page + 1)} className={button}>Next</button>
                </div>
            )}
            <p className="mt-4 text-xs">&ldquo;Sent&rdquo; means the mail server accepted the email. If it isn&apos;t in the inbox, look in Spam.</p>
        </Panel>
    );
}
