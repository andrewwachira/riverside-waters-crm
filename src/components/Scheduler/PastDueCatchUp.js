"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { getPastDueCandidates, sendPastDueCatchUp } from "@/actions/reminders";
import { getTemplates } from "@/actions/communications";
import { PAST_DUE_TEMPLATE_KEY, renderTemplate, smsParts, describeFilters } from "@/lib/utils/messageTemplates";

const BATCH = 5; // must match the server's limit per call
const formatDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
const btn = "rounded px-4 py-2 text-sm font-medium hover:bg-opacity-90 disabled:opacity-60";

// One-off: send the past-due reminder to clients whose filters expired and who weren't reminded
function PastDueCatchUp({ onSent }) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [candidates, setCandidates] = useState([]);
    const [selected, setSelected] = useState(() => new Set());
    const [template, setTemplate] = useState("");
    const [sending, setSending] = useState(false);
    const [progress, setProgress] = useState(null); // {done, total}
    const [summary, setSummary] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        const [res, tpl] = await Promise.all([getPastDueCandidates(), getTemplates()]);
        if (res.error) toast.error(res.error);
        const list = res.candidates || [];
        setCandidates(list);
        // Valid numbers are ticked by default; invalid ones can't receive SMS anyway
        setSelected(new Set(list.filter((c) => c.phoneValid).map((c) => c.filterId)));
        setTemplate((tpl.templates || []).find((t) => t.key === PAST_DUE_TEMPLATE_KEY)?.body || "");
        setLoading(false);
    }, []);

    useEffect(() => { if (open) load(); }, [open, load]);

    const chosen = candidates.filter((c) => selected.has(c.filterId));
    const toggle = (id) => setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
    const allValid = candidates.filter((c) => c.phoneValid);
    const allSelected = allValid.length > 0 && allValid.every((c) => selected.has(c.filterId));

    const preview = useMemo(() => {
        const c = chosen[0];
        if (!c || !template) return "";
        // The SMS goes to the system's onsite contact, who may not be the client
        const name = c.recipientName || c.clientName;
        const [firstName] = name.split(" ");
        return renderTemplate(template, {
            firstName, fullName: name,
            // same wording the real SMS uses (which names the system when the client has several)
            filters: `${describeFilters(c.filters)}${c.systemLabel ? ` on the ${c.systemLabel}` : ""}`,
        });
    }, [chosen, template]);

    const send = async () => {
        if (!chosen.length) return toast.error("Select at least one client");
        if (!window.confirm(`Send the past-due reminder SMS to ${chosen.length} client${chosen.length === 1 ? "" : "s"}? This can't be undone.`)) return;
        setSending(true);
        setSummary(null);
        const totals = { sent: 0, skipped: 0, failed: 0, problems: [] };
        const ids = chosen.map((c) => c.filterId);
        setProgress({ done: 0, total: ids.length });
        try {
            for (let i = 0; i < ids.length; i += BATCH) {
                const res = await sendPastDueCatchUp({ filterIds: ids.slice(i, i + BATCH) });
                if (res.error) { toast.error(res.error); break; }
                for (const r of res.results) {
                    const name = candidates.find((c) => c.filterId === r.filterId)?.clientName || "Client";
                    if (r.sent) totals.sent++;
                    else if (r.failed) { totals.failed++; totals.problems.push(`${name}: ${r.error}`); }
                    else { totals.skipped++; totals.problems.push(`${name}: skipped (${r.reason})`); }
                }
                setProgress({ done: Math.min(i + BATCH, ids.length), total: ids.length });
            }
        } catch (err) {
            toast.error("Sending stopped part-way. Already-sent clients won't be texted again if you retry.");
        } finally {
            setSending(false);
            setSummary(totals);
            if (totals.sent) toast.success(`Sent ${totals.sent} past-due reminder${totals.sent === 1 ? "" : "s"}`);
            onSent?.();
            load();
        }
    };

    return (
        <div className="mt-8 rounded-md border border-rose-300 bg-white p-5 shadow-default dark:border-rose-800 dark:bg-boxdark">
            <div className="flex flex-wrap items-center gap-3">
                <div>
                    <h3 className="text-lg font-semibold text-black dark:text-white">Past-due catch-up</h3>
                    <p className="text-sm">Text every client whose filters have already expired and who hasn&apos;t had a past-due reminder yet.</p>
                </div>
                <button type="button" onClick={() => setOpen(!open)} className={`${btn} ml-auto bg-rose-600 text-white`}>{open ? "Hide" : "Review past-due clients"}</button>
            </div>

            {open && (
                <div className="mt-5">
                    {loading ? <p className="p-4 text-sm">Finding past-due filters...</p> : !candidates.length ? (
                        <p className="rounded border border-stroke p-4 text-sm dark:border-strokedark">No past-due filters are waiting for a reminder.</p>
                    ) : (
                        <>
                            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
                                <label className="flex cursor-pointer items-center gap-2">
                                    <input type="checkbox" checked={allSelected} disabled={sending}
                                        onChange={() => setSelected(allSelected ? new Set() : new Set(allValid.map((c) => c.filterId)))} />
                                    Select all {allValid.length} with a valid number
                                </label>
                                <span className="ml-auto">{chosen.length} of {candidates.length} selected</span>
                            </div>
                            <div className="max-h-[360px] overflow-y-auto rounded border border-stroke dark:border-strokedark">
                                <table className="w-full text-left text-sm">
                                    <thead className="sticky top-0 bg-gray-2 dark:bg-meta-4">
                                        <tr><th className="w-10 p-2"></th><th className="p-2">Client</th><th className="p-2">Expired filters</th><th className="p-2">Overdue</th></tr>
                                    </thead>
                                    <tbody>
                                        {candidates.map((c) => (
                                            <tr key={c.filterId} className="border-t border-stroke align-top dark:border-strokedark">
                                                <td className="p-2"><input type="checkbox" checked={selected.has(c.filterId)} disabled={!c.phoneValid || sending} onChange={() => toggle(c.filterId)} /></td>
                                                <td className="p-2 text-black dark:text-white">{c.clientName}
                                                    {c.systemLabel && <div className="text-xs">{c.systemLabel}</div>}
                                                    <div className={`text-xs ${c.phoneValid ? "" : "text-rose-500"}`}>{c.recipientName ? `SMS to ${c.recipientName} · ` : ""}{c.phoneNumber}{c.phoneValid ? "" : " (invalid number - can't be texted)"}</div>
                                                </td>
                                                <td className="p-2">{c.filters.map((f) => <div key={f.filterName}>{f.label} <span className="text-xs">(due {formatDate(f.dueDate)})</span></div>)}</td>
                                                <td className="whitespace-nowrap p-2 text-rose-600">{c.mostDaysOverdue} day{c.mostDaysOverdue === 1 ? "" : "s"}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {preview && (
                                <div className="mt-4 rounded border border-stroke bg-gray-2 p-3 text-sm dark:border-strokedark dark:bg-meta-4">
                                    <p className="mb-1 text-xs font-medium uppercase">Message preview for {chosen[0].clientName} ({smsParts(preview)} SMS parts)</p>
                                    <p className="whitespace-pre-wrap">{preview}</p>
                                    <p className="mt-2 text-xs">Edit the wording under Communications - Riverside Water - Templates (&quot;Filter past due&quot;).</p>
                                </div>
                            )}
                            <div className="mt-4 flex flex-wrap items-center gap-3">
                                <button type="button" onClick={send} disabled={sending || !chosen.length} className={`${btn} bg-rose-600 text-white`}>
                                    {sending ? "Sending..." : `Send past-due reminder to ${chosen.length} client${chosen.length === 1 ? "" : "s"}`}
                                </button>
                                {progress && <span className="text-sm">{progress.done} of {progress.total} processed</span>}
                            </div>
                        </>
                    )}
                    {summary && (
                        <div className="mt-4 rounded border border-stroke p-3 text-sm dark:border-strokedark">
                            <p><span className="text-meta-3">{summary.sent} sent</span> - {summary.skipped} skipped - <span className="text-rose-500">{summary.failed} failed</span></p>
                            {summary.problems.length > 0 && (
                                <ul className="mt-2 list-disc pl-5">{summary.problems.slice(0, 30).map((p, i) => <li key={i}>{p}</li>)}</ul>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export default PastDueCatchUp;
